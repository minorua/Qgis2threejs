// (C) 2014 Minoru Akagi
// SPDX-License-Identifier: MIT

import { THREE } from "../three.js";

import { app, conf, modules, LayerType, DEMMaterial } from "../core.js";
import { MapLayer } from "./layer.js";
import { Material } from "../material.js";
import { createWallGeometry, decodeBase64TypedArrayObject, getBoundaryLines } from "../utils.js";
import { buildTileset, DEMPlugin } from "../tiles/demplugin.js";

import type { DEMBlockData, DEMBlockGridData, DEMBlockMeshData, DEMLayerData, DEMLayerProperties, DEMTileData, DEMTileEntry, MapExtent, ParsedGridGeomData, ParsedMeshGeomData, Point3, RuntimeTile, TileDataResponse, Tileset, Vec3 } from "../types.js";
import type { Scene } from "../scene.js";


export class DEMLayer extends MapLayer {

	type = LayerType.DEM;
	blocks: DEMBlockBase[] = [];
	sideVisible: boolean = false;
	auxiliaryMtl: Partial<Record<"sides", Material>> = {};
	tilesRenderer = null;
	tilesDEMPlugin: DEMPlugin | null = null;

	anim?: any[];

	declare properties: DEMLayerProperties;

	clearObjects() {
		super.clearObjects();

		if (this.tilesRenderer) {
			this.tilesDEMPlugin.pendingRequests.clear();
			this.removeObject(this.tilesRenderer.group);
			app.scene.removeTilesRenderer(this.tilesRenderer);
			this.tilesRenderer = null;
			this.tilesDEMPlugin = null;
		}
	}

	loadLayerData(data: DEMLayerData, scene: Scene): void {
		this.clearObjects();
		super.loadLayerData(data, scene);

		this.blocks = [];

		if (data.properties) {
			this._loadAuxiliaryMaterials(data.properties);
		}

		// tiles renderer
		if (data.tilesetParams) {
			const mod = modules["3d-tiles-renderer"];
			if (!mod) return;

			const plugin = new DEMPlugin(this);
			plugin.tileset = buildTileset(data.tilesetParams, this);
			if (data.body && data.body.contents) {
				// export
				for (const entry of data.body.contents as DEMTileEntry[]) {
					plugin.tileEntries.set(entry.tileId, entry);
				}
			}

			if (conf.tiles.showBoundingBox) {
				plugin.showBoundingBox = true;
				plugin.showBoundingVolume = true;
			}

			this.tilesDEMPlugin = plugin;

			const renderer = new mod.TilesRenderer();
			renderer.registerPlugin(plugin);
			renderer.setCamera(app.camera);
			renderer.setResolutionFromRenderer(app.camera, app.renderer);
			renderer.addEventListener("needs-update", () => this.requestRender());

			if (conf.preview) {
				const { lruCache, downloadQueue } = renderer;

				// Replace the renderer's default LRU cache and download queue.
				renderer.lruCache = new mod.LRUCache();
				renderer.lruCache.unloadPriorityCallback = lruCache.unloadPriorityCallback;

				renderer.downloadQueue = new mod.DownloadPriorityQueue();
				renderer.downloadQueue.maxJobsPerOrigin = 6;
				renderer.downloadQueue.priorityCallback = downloadQueue.priorityCallback;
			}
			this.tilesRenderer = renderer;

			this.addObject(this.tilesRenderer.group);
			scene.addTilesRenderer(this.tilesRenderer);

			return;
		}

		if (data.body && data.body.contents) {
			data.body.contents.forEach((block) => this.loadBlockData(block, scene));
		}
	}

	loadTileDataResponse(data: TileDataResponse) {
		if (this.tilesDEMPlugin) this.tilesDEMPlugin.dataReceived(data.url, data.data);
	}

	_loadAuxiliaryMaterials(p: DEMLayerProperties) {
		["sides"].forEach((a) => {
			if (!p[a]) return;

			const m = new Material();
			m.loadData(p[a].mtl);
			this.materials.add(m);
			this.auxiliaryMtl[a] = m;
		});
	}

	loadBlockData(data: DEMBlockData, scene: Scene): void {
		super.loadBlockData(data, scene);

		let block = this.blocks[data.block];
		if (block === undefined) {
			block = this.blocks[data.block] = createBlock(this);
		}

		block.loadData(data, this);
	}

	get opacity() {
		return this.materials.getOpacity(this.currentMtlIndex);
	}

	set opacity(value: number) {
		this.materials.setOpacity(value, this.currentMtlIndex);
		this.requestRender();
	}

	get currentMtlIndex(): number {
		return this.properties.mtlIndex || 0;
	}

	set currentMtlIndex(mtlIndex: number) {
		this.properties.mtlIndex = mtlIndex;

		if (this.tilesRenderer) {
			this.tilesDEMPlugin.setTileMaterialUpdaters(mtlIndex);
			return;
		}

		for (const block of this.blocks) {
			const mesh = block.obj;
			const material = block.materials[mtlIndex];
			if (!mesh || !material) continue;

			if (mesh.material) this.materials.removeItem(mesh.material, true);

			mesh.material = material.mtl;

			this.materials.add(material);
		}
		this.requestRender();
	}

	boundingBox() {
		if (!this.tilesRenderer || !this.tilesRenderer.rootTileset) return super.boundingBox();

		const tileset = this.tilesRenderer.rootTileset as Tileset;
		const box = tileset.root.boundingVolume.box;
		const center = new THREE.Vector3().fromArray(box);
		const halfSize = new THREE.Vector3(box[3], box[7], box[11])
		return new THREE.Box3().setFromCenterAndSize(center, halfSize.multiplyScalar(2));
	}

	setSideVisible(visible: boolean) {
		this.sideVisible = visible;
		this.objectGroup.traverse((obj) => {
			if (obj.name == "side" || obj.name == "bottom") obj.visible = visible;
		});
	}

	visibleObjects() {
		const objs = [];
		if (!this.visible) return objs;

		this.objectGroup.traverse((obj) => {
			if (obj instanceof THREE.Mesh && obj.name != "side" && obj.name != "bottom") objs.push(obj);
		});
		return objs;
	}

	// texture animation
	prepareTexAnimation(from: number, to: number) {
		this.anim = [];
		for (const block of this.blocks) {
			const imgFrom = (block.materials[from].mtl as DEMMaterial).map.image as HTMLImageElement;
			const imgTo = (block.materials[to].mtl as DEMMaterial).map.image as HTMLImageElement;

			const canvas = document.createElement("canvas");
			canvas.width = (imgFrom.width > imgTo.width) ? imgFrom.width : imgTo.width;
			canvas.height = (imgFrom.width > imgTo.width) ? imgFrom.height : imgTo.height;

			const ctx = canvas.getContext("2d");

			const tex = new THREE.CanvasTexture(canvas);
			tex.anisotropy = conf.texture.anisotropy;
			tex.colorSpace = THREE.SRGBColorSpace;

			const opt: any = {
				map: tex,
				side: THREE.DoubleSide,
				transparent: true
			};

			let mtl;
			const m = block.obj.material;
			if (m) {
				if (m instanceof THREE.MeshToonMaterial) {
					mtl = new THREE.MeshToonMaterial(opt);
				}
				else if (m instanceof THREE.MeshPhongMaterial) {
					mtl = new THREE.MeshPhongMaterial(opt);
				}
				else if (m instanceof THREE.MeshStandardMaterial) {
					if ("metalness" in m) opt.metalness = m.metalness;
					if ("roughness" in m) opt.roughness = m.roughness;
					mtl = new THREE.MeshStandardMaterial(opt);
				}
				else if (m instanceof THREE.MeshBasicMaterial) {
					mtl = new THREE.MeshBasicMaterial(opt);
				}
			}
			if (mtl === undefined) {
				mtl = new THREE.MeshLambertMaterial(opt);
			}

			block.obj.material = mtl;
			this.materials.add(mtl);

			this.anim.push({
				img_from: imgFrom,
				img_to: imgTo,
				ctx: ctx,
				tex: mtl.map
			});
		}
	}

	setTextureAt(progress: number | null, effect: number) {

		if (this.anim === undefined) return;

		var w, h, w0, h0, w1, h1, ew, ew1;
		for (const a of this.anim) {
			w = a.ctx.canvas.width;
			h = a.ctx.canvas.height;
			w0 = a.img_from.width;
			h0 = a.img_from.height;
			w1 = a.img_to.width;
			h1 = a.img_to.height;

			if (effect == 0) {  // fade in
				a.ctx.globalAlpha = 1;
				a.ctx.drawImage(a.img_from,
					0, 0, w0, h0,
					0, 0, w, h);
				a.ctx.globalAlpha = progress;
				a.ctx.drawImage(a.img_to,
					0, 0, w1, h1,
					0, 0, w, h);
			}
			else if (effect == 2) {  // slide to left (not used)
				if (progress === null) {
					a.ctx.drawImage(a.img_from,
						0, 0, w0, h0,
						0, 0, w, h);
				}
				else {
					ew1 = w1 * progress;
					ew = w * progress;
					a.ctx.drawImage(a.img_to,
						w1 - ew1, 0, ew1, h1,
						w - ew, 0, ew, h);
				}
			}
			a.tex.needsUpdate = true;
		}
	}
}


class DEMBlockBase {

	materials: Material[] = [];
	obj!: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;

	loadData(data: DEMBlockData, layer: DEMLayer) {
		if ("materials" in data === false) return;

		const mesh = this.obj;
		for (const m of data.materials) {
			if (!m) continue;

			const material = new Material();
			material.loadData(m, () => layer.requestRender());
			this.materials[m.mtlIndex] = material;

			if (m.mtlIndex === layer.currentMtlIndex) {
				if (mesh) {		// current material changed in preview
					if (mesh.material) layer.materials.removeItem(mesh.material, true);
					mesh.material = material.mtl;
				}
				layer.materials.add(material);
				layer.requestRender();
			}
		}
	}

	buildAuxiliaryObjects(layer, geom, parent) {
		if (layer.properties.sides) {
			const boundaries = getBoundaryLines(geom);

			parent.add(...this.buildSides(boundaries, layer.properties.sides.bottom, layer.auxiliaryMtl.sides.mtl));
			parent.add(this.buildBottom(geom, layer.properties.sides.bottom, layer.auxiliaryMtl.sides.mtl));

			layer.sideVisible = true;
		}
	}

	buildSides(boundaries: Vec3[][], z0: number, material: THREE.Material): THREE.Mesh[] {
		const sides = [];
		for (const boundary of boundaries) {
			// TODO: counter clockwise order and front side material
			const side_geom = createWallGeometry(boundary.flat(), () => z0);

			const side = new THREE.Mesh(side_geom, material);
			sides.push(side);
		}
		return sides;
	}

	buildBottom(surfaceGeom: THREE.BufferGeometry, z0: number, material: THREE.Material): THREE.Mesh {
		// TODO: back side material
		const bottom = new THREE.Mesh(surfaceGeom, material);
		bottom.scale.z = 0;
		bottom.position.z = z0;
		return bottom;
	}
}


class DEMGridBlock extends DEMBlockBase {

	loadData(data: DEMBlockGridData, layer: DEMLayer): THREE.Mesh | void {
		super.loadData(data, layer);

		const grid_geom = data.geometry;
		if (grid_geom === undefined) return;

		const geometry = new GridGeometry();
		const material = (this.materials[layer.currentMtlIndex] || {}).mtl;

		const mesh = new THREE.Mesh(geometry, material);
		mesh.scale.z = grid_geom.zScale;
		mesh.position.fromArray(grid_geom.translate);

		let dataPromise: Promise<ParsedGridGeomData>;
		if ("url" in grid_geom.grid) {
			dataPromise = app.loadJSONBinaryFile(grid_geom.grid.url);
		}
		else if (data["_jsonbinary"]) {
			dataPromise = Promise.resolve(grid_geom.grid as ParsedGridGeomData);
		}
		else {
			dataPromise = decodeBase64TypedArrayObject(grid_geom.grid);
		}
		dataPromise.then((grid_data) => {
			geometry.loadData(grid_data);

			this.buildAuxiliaryObjects(layer, geometry, mesh);

			material.needsUpdate = true;		// update shader after computing vertex normals
			app.scene.sphereNeedsUpdate = true;
			layer.requestRender();
		});

		layer.addObject(mesh);
		this.obj = mesh;
		return mesh;
	}
}

class DEMMeshBlock extends DEMBlockBase {

	loadData(data: DEMBlockMeshData, layer: DEMLayer): THREE.Mesh | void {
		super.loadData(data, layer);

		const mesh_geom = data.geometry;
		if (mesh_geom === undefined) return;

		const geometry = new THREE.BufferGeometry();
		const material = (this.materials[layer.currentMtlIndex] || {}).mtl;

		const mesh = new THREE.Mesh(geometry, material);
		mesh.scale.z = mesh_geom.zScale;
		mesh.position.fromArray(mesh_geom.translate);

		let dataPromise: Promise<ParsedMeshGeomData>;
		if ("url" in mesh_geom.mesh) {
			dataPromise = app.loadJSONBinaryFile(mesh_geom.mesh.url);
		}
		else {    // preview
			dataPromise = decodeBase64TypedArrayObject(mesh_geom.mesh);
		}
		dataPromise.then(mesh_data => {
			this.setGeometryData(geometry, mesh_data);
			if (!geometry.getAttribute("uv") && mesh_data.extent) {
				this.calculateUVs(geometry, mesh_data.extent, layer.sceneData.origin);
			}
			this.buildAuxiliaryObjects(layer, geometry, mesh);

			app.scene.sphereNeedsUpdate = true;
			layer.requestRender();
		});

		layer.addObject(mesh);
		this.obj = mesh;
		return mesh;
	}

	setGeometryData(geom: THREE.BufferGeometry, data: ParsedMeshGeomData) {
		geom.setAttribute("position", new THREE.Float32BufferAttribute(data.vertices, 3));

		geom.setIndex(new THREE.Uint32BufferAttribute(data.indices, 1));

		if (data.uvs) {
			geom.setAttribute("uv", new THREE.Float32BufferAttribute(data.uvs, 2));
		}

		geom.computeBoundingSphere();
		geom.computeBoundingBox();
		geom.computeVertexNormals();

		// update shader after computing vertex normals
		if (this.obj && this.obj.material) {
			this.obj.material.needsUpdate = true;
		}
	}

	calculateUVs(geom: THREE.BufferGeometry, extent: MapExtent, localOrigin: Point3) {
		const vert = geom.getAttribute("position").array;

		const {width, height} = extent;
		const x0 = extent.cx - localOrigin.x - width * 0.5;
		const y0 = extent.cy - localOrigin.y - height * 0.5;

		const uvs = [];
		for (let i = 0; i < vert.length; i += 3) {
			uvs.push((vert[i] - x0) / width, (vert[i + 1] - y0) / height);
		}
		geom.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
	}
}


type BlockConstructor = new () => DEMBlockBase;

function createBlock(layer: DEMLayer) {
	const { dataType } = layer.properties;

	let BlockClass: BlockConstructor = (dataType === "mesh") ? DEMMeshBlock : DEMGridBlock;

	return new BlockClass();
}


/*
 The GridGeometry class is almost the same as PlaneGeometry, but it does not
 generate triangles that include vertices with no-data values.

 It supports tile mode. When the grid has margin areas (right/top)
 with no actual data, pass `segments` explicitly so that UV coordinates
 are calculated based on the full tile extent rather than only the
 data-containing region.
*/
export class GridGeometry extends THREE.BufferGeometry {

	private surfaceFaces = 0;

	// The grid emits faces row by row, west to east. For both (a,b,d)
	// and (b,c,d), the first vertex is on the left, the second on the
	// bottom, and the third at the top right. Search that existing index
	// so missing vertices don't require a second copy of the DEM.
	heightAt(x: number, y: number) {
		const { min, max } = this.boundingBox;
		if (x < min.x || x > max.x || y < min.y || y > max.y) return;

		const p = this.getAttribute("position");
		const idx = this.index.array;
		const lowerBound = (lo: number, hi: number, before: (i: number) => boolean) => {
			while (lo < hi) {
				const mid = (lo + hi) >> 1;
				if (before(3 * mid)) lo = mid + 1;
				else hi = mid;
			}
			return lo;
		};

		const ray = new THREE.Ray(new THREE.Vector3(x, y, max.z + 1), new THREE.Vector3(0, 0, -1));
		const face = new THREE.Triangle();
		const hit = new THREE.Vector3();

		// Check both neighbours at a shared edge. One may be a hole.
		let row = lowerBound(0, this.surfaceFaces, i => p.getY(idx[i + 1]) > y);
		while (row < this.surfaceFaces) {
			const top = p.getY(idx[row * 3 + 2]);
			if (top < y) break;
			const end = lowerBound(row, this.surfaceFaces, i => p.getY(idx[i + 2]) === top);
			const start = lowerBound(row, end, i => p.getX(idx[i + 2]) < x);
			for (let i = start * 3; i < end * 3 && p.getX(idx[i]) <= x; i += 3) {
				face.setFromAttributeAndIndices(p, idx[i], idx[i + 1], idx[i + 2]);
				if (ray.intersectTriangle(face.a, face.b, face.c, false, hit)) return hit.z;
			}
			row = end;
		}
	}

	/**
	 * @param data
	 * @param skirtDepth - Depth of the skirt. 0 disables the skirt, a positive value specifies the skirt depth,
	 * 					   and -1 uses an automatically calculated depth.
	 */
	loadData(data: ParsedGridGeomData, skirtDepth: number = 0) {
		const { array, columns, rows, extent, nodata: nodata_raw, segments } = data;
		const nodata = (nodata_raw instanceof Float32Array) ? nodata_raw[0] : nodata_raw;

		const { width, height }  = extent;
		const isTileMode = (segments !== undefined);
		const segmentsX = (isTileMode) ? segments : columns - 1;
		const segmentsY = (isTileMode) ? segments : rows - 1;
		const segment_width = width / segmentsX;
		const segment_height = ((isTileMode) ? width : height) / segmentsY;
		const half_w = width / 2;
		const half_h = ((isTileMode) ? width : height) / 2;
		const iyd = (isTileMode) ? segments - rows + 1 : 0;

		const indices = [];
		const vertices = [];
		const uvs = [];

		let vertexIndex = 0;
		let currIndices = new Array(columns);
		let prevIndices = new Array(columns);

		const topIndices = new Array(columns).fill(-1);
		const bottomIndices = new Array(columns).fill(-1);
		const leftIndices = new Array(rows).fill(-1);
		const rightIndices = new Array(rows).fill(-1);

		let zmin = Number.POSITIVE_INFINITY;
		let zmax = Number.NEGATIVE_INFINITY;

		for (let iy = 0; iy < rows; iy++) {

		    currIndices.fill(-1);

			const iyt = iy + iyd;
			const y = -iyt * segment_height + half_h;
			const v = 1 - (iyt / segmentsY);

			for (let ix = 0; ix < columns; ix++) {

				const i = ix + iy * columns;
				const z = array[i];

				if (z === nodata) continue;

				if (z < zmin) zmin = z;
				if (z > zmax) zmax = z;

				currIndices[ix] = vertexIndex;

				if (skirtDepth) {
					if (iy === 0) topIndices[ix] = vertexIndex;
					if (iy === rows - 1) bottomIndices[ix] = vertexIndex;
					if (ix === 0) leftIndices[iy] = vertexIndex;
					if (ix === columns - 1) rightIndices[iy] = vertexIndex;
				}

				++vertexIndex;

				const x = ix * segment_width - half_w;

				vertices.push(x, y, z);
				uvs.push(ix / segmentsX, v);

				if (ix === 0 || iy === 0) continue;

				/*
				prev: a - d
				      | / |
				curr: b - c
				*/
				const a = prevIndices[ix - 1];
				const b = currIndices[ix - 1];
				const c = currIndices[ix];
				const d = prevIndices[ix];

				if (b === -1 || d == -1) continue
				if (a !== -1) indices.push(a, b, d);
				if (c !== -1) indices.push(b, c, d);
			}

			[prevIndices, currIndices] = [currIndices, prevIndices];
		}

		this.setIndex(indices);
		this.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
		this.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
		this.computeVertexNormals();
		this.computeBoundingSphere();
		this.computeBoundingBox();

		this.surfaceFaces = indices.length / 3;  // Exclude vertical skirts.
		if (!skirtDepth) return;

		if (skirtDepth == -1) {
			skirtDepth = (zmax - zmin) * 0.05;
		}

		const addSkirt = (boundary: number[]) => {
			for (let i = 0; i < boundary.length - 1; i++) {
				const v1 = boundary[i];
				const v2 = boundary[i + 1];

				if (v1 === -1 || v2 === -1) continue;

				const x1 = vertices[v1 * 3];
				const y1 = vertices[v1 * 3 + 1];
				const z1 = vertices[v1 * 3 + 2];

				const x2 = vertices[v2 * 3];
				const y2 = vertices[v2 * 3 + 1];
				const z2 = vertices[v2 * 3 + 2];

				vertices.push(
					x1, y1, z1,
					x2, y2, z2,
					x1, y1, z1 - skirtDepth,
					x2, y2, z2 - skirtDepth
				);

				uvs.push(
					uvs[v1 * 2], uvs[v1 * 2 + 1],
					uvs[v2 * 2], uvs[v2 * 2 + 1],
					uvs[v1 * 2], uvs[v1 * 2 + 1],
					uvs[v2 * 2], uvs[v2 * 2 + 1]
				);

				const top1 = vertexIndex++;
				const top2 = vertexIndex++;
				const bottom1 = vertexIndex++;
				const bottom2 = vertexIndex++;

				indices.push(
					top1, top2, bottom2,
					top1, bottom2, bottom1
				);
			}
		};

		addSkirt(topIndices);
		addSkirt(rightIndices);
		addSkirt(bottomIndices.reverse());
		addSkirt(leftIndices.reverse());

		const normals = Array.from(this.getAttribute("normal").array);
		const skirtVertexCount = (vertices.length - normals.length) / 3;
		for (let i = 0; i < skirtVertexCount; i++) {
			normals.push(0, 0, 1);
		}

		this.setIndex(indices);
		this.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
		this.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
		this.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
	}
}

export async function buildTile(layer: DEMLayer, data: DEMTileData, tile: RuntimeTile, showBoundingBox = false, showBoundingVolume = false) {
	const material = new Material();
	material.loadData(("material" in data) ? data.material : data.materials[layer.currentMtlIndex]);
	layer.materials.add(material);

	const grid_geom = data.geometry;

	const geometry = new GridGeometry();
	geometry.loadData(grid_geom.grid as ParsedGridGeomData, -1);

	const mesh = new THREE.Mesh(geometry, material.mtl);
	mesh.scale.z = grid_geom.zScale;
	mesh.position.fromArray(grid_geom.translate);

	mesh.userData.layerId = layer.id;
	mesh.userData.materials = data.materials;

	const { engineData } = tile;
	const mtl = material.mtl as DEMMaterial;
	engineData.materials = [mtl];
	engineData.geometry = [geometry];
	engineData.textures = (mtl.map) ? [mtl.map] : [];
	engineData.scene = mesh;
	engineData.metadata = null;

	if (showBoundingBox) {
		const helper = new THREE.Box3Helper(
			geometry.boundingBox,
			0xffff00
		);
		helper.updateMatrixWorld();     // necessary because the helper is a grandchild of TilesGroup, which does not call this
		mesh.add(helper);
	}

	if (showBoundingVolume) {
		const box = tile.boundingVolume.box;
		const helper = new THREE.Box3Helper(
			new THREE.Box3().setFromCenterAndSize(
				new THREE.Vector3().fromArray(box),
				new THREE.Vector3(box[3] * 2, box[7] * 2, box[11] * 2)
			),
			0x33ff33
		);
		layer.objectGroup.add(helper);
	}

	return true;
}
