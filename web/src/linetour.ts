// SPDX-License-Identifier: MIT

import { THREE } from "./three.js";
import { GridGeometry } from "./layer/demlayer.js";
import { app, LayerType, NODATA_Z_THRESHOLD } from "./core.js";

import type { GeomData, RenderableObject } from "./types.js";
import type { LineLayer } from "./layer/linelayer.js";

// One LineString per rendered part, including pipes made of multiple meshes.
// The exporter already applies the scene origin and vertical exaggeration.
export function linePath(layer: LineLayer, object: RenderableObject) {
    if (layer?.type !== LayerType.Line || !object) return;
    const feature = layer.features[object.userData.featureIdx];
    const part = feature?.objs?.indexOf(object);
    const line = (feature?.geom as GeomData)?.lines?.[part];
    if (!line?.length) return;

    const nested = Array.isArray(line[0]);
    if (nested && !line.every(p => Array.isArray(p) && p.length === 3)) return;
    const xyz = nested ? line.flat() : line as number[];
    if (xyz.length % 3) return;

    // Use horizontal distances so a change in Z scale doesn't change the pace.
    const distances = new Float64Array(xyz.length / 3);
    let length = 0;
    for (let i = 0; i < xyz.length; i += 3) {
        const x = xyz[i], y = xyz[i + 1], z = xyz[i + 2];
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || z < NODATA_Z_THRESHOLD) return;
        if (i === 0) continue;
        const d = Math.hypot(x - xyz[i - 3], y - xyz[i - 2]);
        if (!d && z !== xyz[i - 1]) return; // No heading for a vertical segment.
        length += d;
        distances[i / 3] = length;
    }
    if (!length || !Number.isFinite(length)) return;

    const next = new THREE.Vector3();
    function sample(distance: number, out: THREE.Vector3) {
        let lo = 0, hi = distances.length - 1;
        if (distance >= length) return out.fromArray(xyz, hi * 3);
        while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (distances[mid] <= distance) lo = mid;
            else hi = mid;
        }
        const t = (distance - distances[lo]) / (distances[hi] - distances[lo]);
        return out.fromArray(xyz, lo * 3).lerp(next.fromArray(xyz, hi * 3), t);
    }

    return { layer, object, length, sample };
}

export function tourCamera(path: ReturnType<typeof linePath>) {
    const { scene, camera, controls } = app;
    const { length, sample } = path;
    const extent = scene.userData.baseExtent;
    // Very short paths in large scenes can fall inside the near plane.
    // Limit the influence of a distant initial viewpoint.
    const clearance = Math.min(2 * camera.near, 0.002 * Math.max(extent.width, extent.height));
    const height = Math.max(Math.min(extent.width, length) * 0.05, clearance);
    // Stop short of the last vertex so it stays in view even at the edge
    // of the exported terrain. The look-ahead also eases turns at bends.
    const lead = Math.min(1.5 * height, length / 4);
    const heading = new THREE.Vector3(0, 1, 0);
    const point = new THREE.Vector3(), box = new THREE.Box3();
    const inverse = new THREE.Matrix4();
    const ray = new THREE.Raycaster();
    ray.ray.direction.set(0, 0, -1);

    function lift(p: THREE.Vector3, mesh: THREE.Mesh) {
        const g = mesh.geometry;
        if (g instanceof GridGeometry && !inverse.elements[8] && !inverse.elements[9]) {
            point.copy(p).applyMatrix4(inverse);
            const z = g.heightAt(point.x, point.y);
            if (z !== undefined) {
                point.z = z;
                p.z = Math.max(p.z, point.applyMatrix4(mesh.matrixWorld).z);
            }
        }
        else {
            // Clipped or tilted surfaces need a world-space intersection.
            ray.ray.origin.copy(p).z = box.max.z + height;
            if (!ray.ray.intersectsBox(box)) return;
            const hit = ray.intersectObject(mesh, false)[0];
            if (hit) p.z = Math.max(p.z, hit.point.z);
        }
    }

    return (fraction: number) => {
        const d = (length - lead) * fraction;
        const eye = sample(d, camera.position);
        const target = sample(d + lead, controls.target);

        // Sparse lines can dip below ridges. Follow the highest visible DEM,
        // ignoring vector roofs and accessories such as side walls.
        for (const layer of Object.values(scene.mapLayers)) {
            if (layer.type !== LayerType.DEM || !layer.visible || layer.opacity === 0) continue;
            layer.objectGroup.traverseVisible(mesh => {
                if (!(mesh instanceof THREE.Mesh) || mesh.userData.layerId !== layer.id) return;
                const g = mesh.geometry;
                if (!g.boundingBox || g.boundingBox.isEmpty()) return;
                mesh.updateWorldMatrix(true, false);
                inverse.copy(mesh.matrixWorld).invert();
                box.copy(g.boundingBox).applyMatrix4(mesh.matrixWorld);
                lift(eye, mesh);
                lift(target, mesh);
            });
        }

        // A path doubling straight back can put the target exactly below
        // the camera, where the Z-up lookAt direction has no defined heading.
        point.subVectors(target, eye).z = 0;
        if (point.lengthSq() > height * height * 1e-10) heading.copy(point).normalize();
        else target.addScaledVector(heading, height * 1e-5);
        eye.z += height;
        camera.lookAt(target);
    };
}
