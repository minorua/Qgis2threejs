// (C) 2014 Minoru Akagi
// SPDX-License-Identifier: MIT
// https://github.com/minorua/Qgis2threejs

import { THREE } from "./three.js";

import { conf } from "./conf.js";

import type { App, Gui, Modules, Tweens } from "./types.js";

export { conf };

export const app = {} as App;

export const gui = {

	modules: [],
	dat: null

} as Gui;

export const modules = { THREE } as Modules;

export const tweens: Tweens = {};

export const deg2rad = Math.PI / 180;
export const NODATA_Z_THRESHOLD = -1e38;

/**
 * @enum {string}
 */
export const LayerType = {

	DEM: "dem",
	Point: "point",
	Line: "line",
	Polygon: "polygon",
	PointCloud: "pc"

};

export type LayerType = typeof LayerType[keyof typeof LayerType];

/**
 * @enum {number}
 */
export const MaterialType = {

	MeshLambert: 0,
	MeshPhong: 1,
	MeshToon: 2,
	MeshBasic: 8,
	MeshStandard: 7,

	Line: 3,
	MeshLine: 4,
	Sprite: 5,
	Point: 6,
	Marker: 9,

	Unknown: -1

} as const;

export type MaterialType = typeof MaterialType[keyof typeof MaterialType];

export type DEMMaterialType =
	| typeof MaterialType.MeshLambert
	| typeof MaterialType.MeshPhong
	| typeof MaterialType.MeshToon
	| typeof MaterialType.MeshBasic
	| typeof MaterialType.MeshStandard;

export type VectorMaterialType =
    | DEMMaterialType
	| typeof MaterialType.Line
	| typeof MaterialType.MeshLine
	| typeof MaterialType.Sprite
	| typeof MaterialType.Point
	| typeof MaterialType.Marker;

export type DEMMaterial =
	| THREE.MeshLambertMaterial
	| THREE.MeshPhongMaterial
	| THREE.MeshToonMaterial
	| THREE.MeshBasicMaterial
	| THREE.MeshStandardMaterial;

export type VectorMaterial =
	| DEMMaterial
	| THREE.PointsMaterial
	| THREE.LineBasicMaterial
	| THREE.LineDashedMaterial
	| THREE.SpriteMaterial;
	// meshline.MeshLineMaterial

/**
 * @enum {number}
 */
export const TweenType = {

	CameraMotion: 64,
	Opacity: 65,
	Texture: 66,
	GrowingLine: 67,
	FlyThrough: 68

};

export type TweenType = typeof TweenType[keyof typeof TweenType];

export const UV = {

	i: new THREE.Vector3(1, 0, 0),
	j: new THREE.Vector3(0, 1, 0),
	k: new THREE.Vector3(0, 0, 1)

};

export function debugLog(...args: any[]) {
	if (conf.debugMode) console.debug(...args);
}

// Expose core objects globally for testing
globalThis.__qgis2threejs = {
	app,
	conf,
	gui,
	modules
};
