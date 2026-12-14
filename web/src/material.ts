// (C) 2017 Minoru Akagi
// SPDX-License-Identifier: MIT

import { THREE } from "./three.js";

import { app, conf, modules, MaterialType } from "./core.js";
import type { MaterialData, ObjectEventMap } from "./types.js";


export class Material {

	loaded = false;

	mtl!: THREE.Material;
	origTransparent!: boolean;
	groupId: number | undefined;

	private _updateAspect?: () => void = null;
	private _callbacks: (() => void)[] = [];

	set(material: THREE.Material) {
		this.mtl = material;
		this.origTransparent = material.transparent;
		return this;
	}

	/**
	 * @param data
	 * @param callback Called after material data has been completely loaded.
	 */
	loadData(data: MaterialData, callback?: () => void) {
		const m = data;
		this.origTransparent = Boolean(m.t);
		this.groupId = ("mtlIndex" in m) ? m.mtlIndex : undefined;

		const opt: any = {};
		let defer = false;

		if (m.image !== undefined) {
			let source = m.image.url || m.image.base64;
			if (source) {
				const loader = new THREE.TextureLoader(app.loadingManager);
				opt.map = loader.load(source, () => this._loadCompleted(callback));
			}
			else {
				const blob = new Blob([m.image.binary], { type: "image/" + m.image.format.toLowerCase() });
				const objectURL = URL.createObjectURL(blob);
				const loader = new THREE.TextureLoader(app.loadingManager);
				opt.map = loader.load(objectURL, (texture) => {
					URL.revokeObjectURL(objectURL);
					this._loadCompleted(callback);
				});
			}
			opt.map.userData.stroke = Boolean(m.image.stroke);
			opt.map.userData.center = m.image.center;
			opt.map.anisotropy = conf.texture.anisotropy;
			opt.map.colorSpace = THREE.SRGBColorSpace;
			defer = true;
		}

		if (m.ds) opt.side = THREE.DoubleSide;
		if (m.flat) opt.flatShading = true;
		if (m.t) opt.transparent = true;

		if (m.c !== undefined) opt.color = m.c;
		if (m.o !== undefined && m.o < 1) {
			opt.opacity = m.o;
			opt.transparent = true;
		}

		if (m.type == MaterialType.MeshStandard) {
			if ("roughness" in m) opt.roughness = m.roughness;
			if ("metalness" in m) opt.metalness = m.metalness;
		}

		const MaterialClass = MaterialFactory[m.type];
		if (MaterialClass) {
			this.mtl = new MaterialClass(opt);
		}
		else {
			switch (m.type) {
				case MaterialType.Point:
					opt.size = m.s;
					this.mtl = new THREE.PointsMaterial(opt);
					break;

				case MaterialType.Line:
					if (m.dashed) {
						opt.dashSize = conf.line.dash.dashSize;
						opt.gapSize = conf.line.dash.gapSize;
						this.mtl = new THREE.LineDashedMaterial(opt);
					}
					else {
						this.mtl = new THREE.LineBasicMaterial(opt);
					}
					break;

				case MaterialType.MeshLine:
					opt.lineWidth = m.thickness;
					if (m.dashed) {
						opt.dashArray = 0.03;
						opt.dashRatio = 0.45;
						opt.dashOffset = 0.015;
						opt.transparent = true;
					}
					// opt.sizeAttenuation = 1;

					this.mtl = new modules.meshline.MeshLineMaterial(opt);
					this._updateAspect = () => this.mtl.resolution.set(app.width, app.height);

					this._updateAspect();
					app.addEventListener("canvasSizeChanged", this._updateAspect);
					break;

				case MaterialType.Sprite:
					opt.color = 0xffffff;
					this.mtl = new THREE.SpriteMaterial(opt);
					break;

				case MaterialType.Marker:
					this.mtl = new MarkerMaterial(opt.map);
					break;
			}
		}

		if (!defer) this._loadCompleted(callback);
	}

	_loadCompleted(anotherCallback: () => void) {
		this.loaded = true;

		for (const callback of this._callbacks) {
			callback();
		}
		this._callbacks.length = 0;

		if (this.mtl instanceof MarkerMaterial) this.mtl._loadCompleted();
		if (anotherCallback) anotherCallback();
	}

	callbackOnLoad(callback: () => void) {
		if (this.loaded) return callback();

		this._callbacks.push(callback);
	}

	dispose() {
		if (!this.mtl) return;

		if (this.mtl.map) this.mtl.map.dispose();   // dispose of texture
		this.mtl.dispose();
		this.mtl = null;

		if (this._updateAspect) {
			app.removeEventListener("canvasSizeChanged", this._updateAspect);
			this._updateAspect = null;
		}
	}
}


export class Materials extends THREE.EventDispatcher {

	array: Material[] = [];
	declare addEventListener: THREE.EventDispatcher<ObjectEventMap>["addEventListener"];
	declare dispatchEvent: THREE.EventDispatcher<ObjectEventMap>["dispatchEvent"];

	add(material: Material | THREE.Material) {
		if (material instanceof Material) {
			this.array.push(material);
		}
		else {
			this.array.push(new Material().set(material));
		}
	}

	get(material: THREE.Material) {
		for (const m of this.array) {
			if (m.mtl === material) return m;
		}
		return null;
	}

	remove(material: Material, dispose: boolean = false) {
		this.removeItem(material.mtl);

		if (dispose) {
			material.dispose();
		}
	}

	mtl(index: number): THREE.Material | MarkerMaterial {
		return this.array[index].mtl;
	}

	loadData(data: MaterialData[]) {
		let iterated = false;

		const callback = () => {
			if (iterated) this.dispatchEvent({ type: "renderRequest" });
		};

		for (const m of data) {
			const mtl = new Material();
			mtl.loadData(m, callback);
			this.add(mtl);
		}
		iterated = true;
	}

	dispose() {
		for (const m of this.array) {
			m.dispose();
		}
		this.array.length = 0;
	}

	addFromObject3D(object: THREE.Object3D) {
		const materials: Set<THREE.Material> = new Set();

		object.traverse((obj) => {
			if ("material" in obj === false) return;

			for (const material of (Array.isArray(obj.material) ? obj.material : [obj.material])) {
				materials.add(material);
			}
		});

		for (const material of materials) {
			this.array.push(new Material().set(material));
		}
	}

	getOpacity(groupId?: number): number {
		for (const m of this.array) {
			if (m.mtl instanceof MarkerMaterial) continue;

			if (groupId === undefined || m.groupId === groupId) {
				return m.mtl.opacity;
			}
		}
		return 1;
	}

	setOpacity(opacity: number, groupId?: number) {
		for (const m of this.array) {
			if (groupId === undefined || m.groupId === groupId) {
				m.mtl.opacity = opacity;

				const t = m.origTransparent || (opacity < 1);
				if (m.mtl.transparent !== t) {
					m.mtl.transparent = t;
					m.mtl.needsUpdate = true;
				}
			}
		}
	}

	setWireframeMode(wireframe: boolean) {
		for (const m of this.array) {
			if (m.mtl instanceof THREE.LineBasicMaterial) continue;
			m.mtl.wireframe = wireframe;
		}
	}

	removeItem(material: THREE.Material, dispose = false) {
		for (let i = this.array.length - 1; i >= 0; i--) {
			if (this.array[i].mtl === material) {
				this.array.splice(i, 1);
				break;
			}
		}
		if (dispose) {
			material.dispose();
		}
	}

	removeItemsByGroupId(groupId: number) {
		for (let i = this.array.length - 1; i >= 0; i--) {
			if (this.array[i].groupId === groupId) {
				this.array.splice(i, 1);
			}
		}
	}

}


const MaterialFactory = {
	[MaterialType.MeshBasic]: THREE.MeshBasicMaterial,
	[MaterialType.MeshLambert]: THREE.MeshLambertMaterial,
	[MaterialType.MeshPhong]: THREE.MeshPhongMaterial,
	[MaterialType.MeshToon]: THREE.MeshToonMaterial,
	[MaterialType.MeshStandard]: THREE.MeshStandardMaterial
};


export class MarkerMaterial {

	loaded = false;
	materials: Map<string, THREE.SpriteMaterial> = new Map();
    texture: THREE.Texture | null = null;

	private _callbacks: (() => void)[] = [];

	constructor(texture: THREE.Texture = null) {
		this.texture = texture;
	}

	loadTexture(url: string): THREE.Texture {
		const loader = new THREE.TextureLoader(app.loadingManager);
		this.texture = loader.load(url, () => this._loadCompleted());
		return this.texture;
	}

    get(color: number, opacity: number = 1): THREE.SpriteMaterial {
		const key = `${color}:${opacity}`;
		const material = this.materials.get(key);
		if (material) return material;

		const opt = {
			color,
			map: this.texture,
			opacity,
			transparent: true
		};

		if (this.texture.userData.stroke) {
			// this.texture.minFilter = THREE.NearestFilter;
			// this.texture.magFilter = THREE.NearestFilter;
		}

		const range = (this.texture.userData.stroke) ? "0.004, 0.01" : "0.2, 0.4";

		const m = new THREE.SpriteMaterial(opt);
		m.onBeforeCompile = (shader) => {
			shader.fragmentShader = shader.fragmentShader.replace(
				'#include <map_fragment>',
				`
vec4 texel = texture2D( map, vMapUv );

const float targetA = 170.0 / 255.0;
float w = 1.0 - smoothstep( {RANGE}, abs( texel.a - targetA ) );

diffuseColor.rgb = mix( texel.rgb, diffuse, w );
diffuseColor.a  *= mix( texel.a, 1.0, w );
`.replace("{RANGE}", range)
			);
		};

		this.materials.set(key, m);
		return m;
	}

    dispose() {
        this.materials.forEach(m => m.dispose());
        this.materials.clear();

		if (this.texture) this.texture.dispose();
		this.texture = null;
	}

	callbackOnLoad(callback: () => void) {
		if (this.loaded) return callback();

		this._callbacks.push(callback);
	}

	_loadCompleted(anotherCallback?: () => void) {
		this.loaded = true;

		for (const callback of this._callbacks) {
			callback();
		}
		this._callbacks.length = 0;

		if (anotherCallback) anotherCallback();
	}

}
