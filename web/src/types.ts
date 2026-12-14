/*
These type definitions are incomplete and may contain inaccuracies
*/
import type * as THREE from "three";
import type { Collada } from "three/addons/loaders/ColladaLoader.js";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";

import type { DEMMaterialType, LayerType, MaterialType, TweenType, VectorMaterialType } from "./core.js";
import type { Scene } from "./scene.js";
import type { MapLayer } from "./layer/layer.js";
import type { DEMLayer } from "./layer/demlayer.js";
import type { LineLayer } from "./layer/linelayer.js";
export type { LayerType, MaterialType, TweenType };

//// Data structures loaded into the application
export interface Point2 {
    x: number;
    y: number;
}

export interface Point3 {
    x: number;
    y: number;
    z: number;
}

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

export interface MapExtent {
    cx: number;
    cy: number;
    width: number;
    height: number;
}

/* Properties */
export interface SceneProperties {
	baseExtent: MapExtent;	 // map base extent in map coordinates. center is (cx, cy).
	origin: Point3;		     // origin of 3D world in map coordinates
	zScale: number;			 // vertical scale factor
    light: string;
    fog?: {
        color: number;
        density: number;
    };
    proj?: string;           // used for lat/lon display
}

export interface LayerProperties {
    type: LayerType;
    name: string;
    clickable: boolean;
    visible: boolean;
}

export interface DEMLayerProperties extends LayerProperties {
    type: "dem";
    dataType: "grid" | "mesh";
    mtlNames: string[];
    mtlIndex: number;
    sides?: {
        mtl: MaterialData;
        bottom: number;
    };
}

interface VectorLayerPropertiesBase extends LayerProperties {
    objType: string;
    fieldNames?: string[];
    label?: LabelProperties;
    sizeAttenuation?: boolean;  // Marker type
}

export interface PointLayerProperties extends VectorLayerPropertiesBase {
    type: "point";
    objType: "Point" | "Marker" | "Sphere" | "Cylinder" | "Cone" | "Box" | "Disk" | "Plane" | "Billboard" | "3D Model";
}

export interface LineLayerProperties extends VectorLayerPropertiesBase {
    type: "line";
    objType: "Line" | "Thick Line" | "Pipe" | "Cone" | "Box" | "Wall";
}

export interface PolygonLayerProperties extends VectorLayerPropertiesBase {
    type: "polygon";
    objType: "Polygon" | "Extruded" | "Overlay";
}

export type VectorLayerProperties = PointLayerProperties | LineLayerProperties | PolygonLayerProperties;

interface LabelProperties {
    relative?: boolean;
    font?: string;
    size?: number;
    color?: string;
    olcolor?: string;
    bgcolor?: string;
    cncolor?: number;
    underline?: boolean;
}

/* Data */
interface BaseData {
    type: string;
}

/* Scene */
export interface SceneData extends BaseData {
    type: "scene";
    properties: SceneProperties;
    layers?: LayerData[];   // export
    animation?: {           // export
        tracks: Track[];
        repeat: boolean;
    };
}

/* Material and Model */
export interface MaterialImageData {
    url?: string;
    base64?: string;
    binary?: Uint8Array | any;
    format?: "WebP" | "PNG" | "JPEG";
}

interface MaterialDataBase<T extends MaterialType> {
    type: T;
    c?: number;         // color
    o?: number;         // opacity
    ds?: boolean | number;  // double-sided
    flat?: boolean | number;
    image?: MaterialImageData;
    t?: boolean | number;        // transparent
}

export interface DEMMaterialData extends MaterialDataBase<DEMMaterialType> {
    mtlIndex: number;
}

export interface VectorMaterialData extends MaterialDataBase<VectorMaterialType> {
    s?: number;         // point size
    dashed?: boolean | number;
    thickness?: number;
    metalness?: number;
    roughness?: number;
}

export type MaterialData = DEMMaterialData | VectorMaterialData;

export interface ModelData {
    url?: string;
    base64?: string;
    ext?: string;
    resourcePath?: string;
}

export type ModelObject = Collada | GLTF;

/* Layer and Block */
export interface LayerData extends BaseData {
    type: "layer";
    id: number;
    properties?: LayerProperties;
}

export interface BlockData extends BaseData {
    type: "block";
    layer: number;
    block: number;
    _jsonbinary?: true;
    _progress?: number;
}

/* DEM layer, block, and tile */
export interface DEMLayerData extends LayerData {
    properties?: DEMLayerProperties;
    body?: {
        contents: DEMBlockData[] | DEMTileEntry[];      // export
    }
    tilesetParams?: TilesetParams;
}

export interface DEMGridData {
    grid: GridGeomDataB64 | GridGeomDataRef | GridGeomDataBinaryJSON | ParsedGridGeomData;
    translate: Vec3;
    zScale: number;
}

export interface DEMMeshData {
    mesh: MeshGeomDataB64 | MeshGeomDataRef | MeshGeomDataBinaryJSON | ParsedMeshGeomData;
    translate: Vec3;
    zScale: number;
}

export interface DEMBlockGridData extends BlockData {
    geometry: DEMGridData;
}

export interface DEMBlockMeshData extends BlockData {
    geometry: DEMMeshData;
}

export interface DEMBlockMaterialData extends BlockData {
    materials: DEMMaterialData[];
}

export interface DEMBlockGridMaterialData extends DEMBlockGridData, DEMBlockMaterialData {}
export interface DEMBlockMeshMaterialData extends DEMBlockMeshData, DEMBlockMaterialData {}

export type DEMBlockData = DEMBlockGridData | DEMBlockMeshData | DEMBlockMaterialData | DEMBlockGridMaterialData | DEMBlockMeshMaterialData;

export interface GridGeomDataB64 {
    array: Base64f32;
    columns: number;
    rows: number;
    extent: MapExtent;
    nodata?: Base64f32;
    segments?: number;
}

export interface GridGeomDataRef {
    url: string;
}

export interface GridGeomDataBinaryJSON {
    array: DataReff32 | any;
    columns: number;
    rows: number;
    extent: MapExtent;
    nodata?: DataReff32 | any;
    segments?: number;
}

export interface ParsedGridGeomData {
    array: Float32Array;     // DEM values
    columns: number;         // Number of columns of actual grid data
    rows: number;            // Number of rows of actual grid data
    extent: MapExtent;       // Extent of the plane in map coordinates
    nodata?: Float32Array1;  // No data value
    segments?: number;       // Segments of a tile side. When supplied, the grid is treated as a square tile.
}

export interface MeshGeomDataB64 {
    vertices: Base64f32;
    indices: Base64I32;
    uvs?: Base64f32;
    extent?: MapExtent;     // necessary for uv calculation
}

export interface MeshGeomDataRef {
    url: string;
}

export interface MeshGeomDataBinaryJSON {
    vertices: DataReff32 | any;
    indices: DataRefI32 | any;
    uvs?: DataReff32 | any;
    extent?: MapExtent;
}

export interface ParsedMeshGeomData {
    vertices: Float32Array;
    indices: Uint32Array;
    uvs?: Float32Array;
    extent?: MapExtent;     // necessary for uv calculation
}

export interface DEMTileData {
    // Empty tile data is allowed when the tile contains no valid grid data.
    geometry?: DEMGridData;
    material?: DEMMaterialData;        // preview
    materials?: DEMMaterialData[];     // export
}

export interface DEMTileEntry extends DEMTileData {
    tileId: string;
}

export interface TilesetParams {
    boundingBox: {
        min: Vec3;
        max: Vec3;
    };
    gridResolution: number;
    gridCols: number;
    gridRows: number;
    maxLevel: number;
    tileSegments: number;
}

export interface Tileset {
    asset: {
        version: string;
    }
    geometricError: number;
    root: Tile;
}

export interface Tile {
    boundingVolume: {
        box: number[];
    };
    geometricError: number;
    parent?: Tile | null;
    children?: Tile[];
    content: {
        uri: string;
    }
    refine: "REPLACE" | "ADD";
}

export interface RuntimeTile extends Tile {
    engineData: any;
}

/* Vector layer and block */
export interface VectorLayerData extends LayerData {
    properties: VectorLayerProperties;
    body: {
        contents?: FeatureBlockData[] | FeatureBlockDataRef[];
        materials?: VectorMaterialData[];
        models?: ModelData[];
    };
}

export interface FeatureBlockData extends BlockData {
    features: FeatureData[];
    featureCount: number;
    startIndex: number;
}

export interface FeatureBlockDataRef extends BlockData {
    url: string;
    featureCount: number;
}

export interface FeatureData {
    geom: GeomData | MeshData;
    mtl?: {
        idx: number;
        brdr?: number;
        edge?: number;
    };
    model?: number;
    prop?: Record<string, string | number>;
    lbl?: string;
    lh?: number;
    anim?: {
        delay: number;
        duration: number;
    };
}

export interface Feature extends FeatureData {
    objs?: RenderableObject[];
}

export type RenderableObject = THREE.Mesh<THREE.BufferGeometry, THREE.Material> | THREE.Line | THREE.Points | THREE.Sprite;

export interface GeomData {
    pts?: number[] | Vec3[];
    lines?: (number[] | Vec3[])[];
    polygons?: Vec2[][][];
    centroids?: Vec3[];
    r?: number;
    w?: number;
    h?: number;
    d?: number;
    l?: number;
    dd?: number;
    bh?: number;
    size?: number;
    scale?: number;
    rotateX?: number;
    rotateY?: number;
    rotateZ?: number;
    rotateO?: THREE.EulerOrder;
    url?: string;
}

export interface MeshData {
    vertices: number[];
    indices: number[];
    centroids: (Vec3 | 0)[];
}

/* Tile data requested from web side */
export interface TileDataResponse extends BaseData {
    type: "tile";
    layer: number;
    url: string;
    data: DEMTileData;
    _jsonbinary?: true;
}

/* Animation */
export interface AnimationData extends BaseData {
    type: "animation";
    tracks: Track[];
    repeat: boolean;
}

export interface TrackData {
    type: string;
    name: string;
    enabled: boolean;
    keyframes: Keyframe[]
}

export interface TweenProps {
    p?: number;
    opacity?: number;
    theta?: number;
    d?: number;
    fx?: number;
    fy?: number;
    fz?: number;
}

export interface Track extends TrackData {
    layerId?: number;
    completed?: boolean;
    prop_list?: TweenProps[];
    currentIndex?: number;
    _keyframes?: Keyframe[];
    onStart?: () => void;
    onUpdate?: (obj: TweenProps, elapsed?: number, isFirst?: boolean) => void;
    onComplete?: (obj: TweenProps) => void;
}

export interface Keyframe {
    delay?: number;
    duration?: number;
    easing?: string;
    narration?: string;
    camera?: CameraStateFK;
    opacity?: number;
    mtlId?: number;
    mtlIndex?: number;
    effect?: string;
    sequential?: boolean;
}

interface CameraStateA {
    pos: Point3;
    lookAt: Point3;
}

interface CameraStateF {
    x: number;
    y: number;
    z: number;
    fx: number;
    fy: number;
    fz: number;
}

export type CameraState = CameraStateA | CameraStateF;

interface CameraStateFK extends CameraStateF {
    phi?: number;
}

export interface NarrationData extends BaseData {
    type: "narration";
    content: string;
}

/* Preview requests, commands and signals */
export interface CameraStateData extends BaseData {
    type: "cameraState";
    state: CameraState;
}

export interface LabelsData extends BaseData {
    type: "labels";
    Header: string;
    Footer: string;
}

export interface SignalData extends BaseData {
    type: "signal";
    name: string;

    success?: boolean;
    is_scene?: boolean;

    layer?: number;
    mtlIndex?: number;
}

export type AppData =
    SceneData
    | DEMLayerData
    | VectorLayerData
    | DEMBlockData
    | FeatureBlockData
    | TileDataResponse;

export type PreviewData =
    AppData
    | AnimationData
    | NarrationData
    | CameraStateData
    | LabelsData
    | SignalData;


//// binary data
type BinaryDataType = "I8" | "f32" | "I32";

interface Base64DataBase {
    _type: BinaryDataType;
    compressed: boolean;
    data: string;
}

interface Base64I8 extends Base64DataBase {
    _type: "I8";
}

interface Base64f32 extends Base64DataBase {
    _type: "f32";
}

interface Base64I32 extends Base64DataBase {
    _type: "I32";
}

export type Base64Data = Base64I8 | Base64f32 | Base64I32;

interface DataRefBase {
    _type: BinaryDataType;
    compressed: boolean;
    offset: number;
    size: number;
}

interface DataRefI8 extends DataRefBase {
    _type: "I8";
}

interface DataReff32 extends DataRefBase {
    _type: "f32";
}

interface DataRefI32 extends DataRefBase {
    _type: "I32";
}

type DataRef = DataRefI8 | DataReff32 | DataRefI32;

/** Float32Array & { length: 1 } */
type Float32Array1 = Float32Array;


//// Interfaces for the app, gui, and modules objects
export interface App {
    /* core objects */
    loadingManager;
    camera;
    container;
    controls;
    renderer;
    scene: Scene;
    viewHelper;
    effect;

    /* state */
    width: number;
    height: number;
    sceneLoaded: boolean;
    labelVisible;
    _wireframeMode: boolean;
    selectedLayer;
    selectedObject;
    mouseDownPoint: THREE.Vector2;
    mouseUpPoint: THREE.Vector2;
    _clickTimer?: ReturnType<typeof setTimeout>;
    queryTargetPosition;

    /* sub-modules */
    animation: AnimationModule;
    cameraAction;
    eventListener;
    measure;

    /* functions */
    dispatchEvent(event);
    addEventListener(type, listener, prepend?: boolean);
    removeEventListener(type, listener);

    init(container: HTMLElement);
    initLoadingManager();

    loadFile(url: string, type: XMLHttpRequestResponseType): Promise<any>;
    loadJSONFile(url: string): Promise<void>;
    loadJSONBinaryFile(url: string): Promise<any>;
    loadModelFile(url: string): Promise<ModelObject>;
    loadSceneFile(url: string): Promise<Scene>;

    loadData(data: AppData): boolean;
    loadModelData(data: Uint8Array, ext: string, resourcePath: string, callback?);

    buildCamera(is_ortho?: boolean);
    setupControls(name?: string);
    buildNorthArrow(declination?: number);
    buildViewHelper();

    adjustCameraNearFar();
    adjustCameraPosition(force?);

    animate();
    start();
    pause();
    resume();

    render(immediate?: boolean);
    setIntervalRender(delay, repeat);
    updateControlsAndRender();
    renderNorthArrow();

    currentViewUrl();
    setCanvasSize(width, height);
    setLabelVisible(visible);
    setRotateAnimationMode(enabled);
    setWireframeMode(wireframe);

    cleanView();
    highlightFeature(object);
    saveCanvasImage(width: number, height: number, fill_background?: boolean, saveImageFunc?: (canvas: HTMLCanvasElement) => void);

    canvasClicked(e);
    intersectObjects(offsetX, offsetY);

    /* private */
    anim_timer;
    highlightObject;
    highlightMaterial;
    modelBuilders;
    urlParams;
    queryMarker: THREE.Mesh;
    _canvasImageUrl: string;
}

interface AnimationModule {
    isActive: boolean;
    start(): void;
    stop(): void;
    keyframes: {
        isActive: boolean;
        isPaused: boolean;
        curveFactor: number;
        easingFunction: (easing) => unknown;
        tracks: Track[];
        clear(): void;
        load(track: Track | Track[]): void;
        start(): void;
        stop(): void;
        pause(): void;
        resume(): void;
    };
    orbit: {
        isActive: boolean;
        start(): void;
        stop(): void;
    };
}

export interface Gui {
    modules;

    /* sub-modules */
    dat;
    popup;
    layerPanel;

    /* functions */
    init();
    clean();
    showHelp();
    showQueryResult(point, layer, obj, show_coords);
    showPrintDialog();
}

export interface Modules {
    THREE;
    BufferGeometryUtils;
    MapControls;
    OrbitControls;
    ColladaLoader;
    GLTFLoader;
    OutlineEffect;
    ViewHelper;
    meshline;
    dat;
}

export interface Tween {
    type: TweenType;
    curveFactor?: number;
    init(track: Track, layer?: MapLayer): void;
}

export interface TweenDEM extends Tween {
    init(track: Track, layer?: DEMLayer): void;
}

export interface TweenLine extends Tween {
    init(track: Track, layer?: LineLayer): void;
}

export type Tweens = Record<string, Tween>;

//// Interface for the pyObj
interface Signal<TArgs extends unknown[] = []> {
    connect(callback: (...args: TArgs) => void): void;
}

export interface PyObj {
    sendData: Signal<[data: PreviewData, viaQueue: boolean]>;

    emitInitialized(): void;
    emitDataLoaded(): void;
    emitDataLoadError(): void;
    emitSceneLoaded(): void;
    emitScriptReady(scriptFileId: number): void;
    emitTweenStarted(index: number): void;
    emitAnimationStopped(): void;

    showStatusMessage(message: string, timeout_ms?: number): void;
    saveBase64(b64str: string, filename: string, is_first: boolean, is_last: boolean): void;
    saveText(text: string, filename: string, is_first: boolean, is_last: boolean): void;
    saveImage(dataUrl: string): void;
    copyToClipboard(dataUrl: string): void;

    requestTileData(url: string): void;

    // dev
    emitRequestedRenderingFinished(): void;
    sendTestResult(testName: string, result: boolean, msg: string): void;
};

//// Event map
export interface ObjectEventMap extends THREE.Object3DEventMap {
	renderRequest: {};
}

export interface SceneEventMap extends ObjectEventMap {
	cameraUpdateRequest: {
		pos: THREE.Vector3;
		focal: THREE.Vector3;
		near: number;
		far: number;
	};
	lightChanged: {
		light: string;
	};
}

export interface ModelEventMap extends THREE.Object3DEventMap {
	modelLoaded: {
		model: ModelObject;
	};
}

export type Q3DEventListener = (...args: any[]) => void;
