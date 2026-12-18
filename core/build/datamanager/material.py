# -*- coding: utf-8 -*-
# (C) 2014 Minoru Akagi
# SPDX-License-Identifier: GPL-2.0-or-later
# begin: 2014-01-16

import os
from typing import NamedTuple

from .base import DataManager
from .image import ImageManager, ImageSource, ImageSourceType, symbolFromImageSource
from ..jsonbinarywriter import BinaryContainer
from ...exportsettings import Layer
from ....utils.basic import builtinMarkerMetadata
from ....utils.logging import logger
from ....utils.qgis import hasStroke


class MaterialType:
    MESH_BASIC = 8
    MESH_LAMBERT = 0
    MESH_PHONG = 1
    MESH_TOON = 2
    MESH_STANDARD = 7

    # Presets based on MESH_STANDARD
    MESH_METAL = 71
    MESH_CLAY = 72

    LINE = 3
    LINE_MESH = 4
    SPRITE_IMAGE = 5
    POINT = 6
    MARKER = 9

    DEFAULT_MESH = 99


class Material(NamedTuple):
    type: int
    color: str = ""
    opacity: float = 1.0
    flat: bool = False
    doubleSide: bool = False
    options: tuple | ImageSource | None = None


class MaterialManager(DataManager):

    _list: list[Material]

    ERROR_COLOR = "0"

    def __init__(self, imageManager: ImageManager, layer: Layer, defaultMaterialType=MaterialType.MESH_LAMBERT):
        super().__init__()
        self.imageManager = imageManager
        self.layer = layer
        self.defaultMaterialType = defaultMaterialType

    def _indexCol(self, mtl: Material):
        if mtl.color[0:2] != "0x":
            logger.warning(f"Invalid color value: {mtl.color}")
            mtl = mtl._replace(color=self.ERROR_COLOR)

        return self._index(mtl)

    def getMeshIndex(self, type=MaterialType.DEFAULT_MESH, color="", opacity=1.0, flat=False, doubleSide=False, options: tuple | ImageSource | None = None):
        return self._indexCol(Material(type, color, opacity, flat, doubleSide, options))

    def getLineIndex(self, color, opacity=1, dashed=False):
        return self._indexCol(Material(MaterialType.LINE, color, opacity, options=(dashed,)))

    def getMeshLineIndex(self, color, opacity=1, thickness=1, dashed=False):
        return self._indexCol(Material(MaterialType.LINE_MESH, color, opacity, options=(thickness, dashed)))

    def _indexTex(self, texture, opacity, shading, flat=False, doubleSide=True):
        m = Material(MaterialType.DEFAULT_MESH if shading else MaterialType.MESH_BASIC, opacity=opacity, flat=flat, doubleSide=doubleSide, options=texture)
        return self._index(m)

    def getMapImageIndex(self, width, height, extent, dataExtent=None, opacity=1, transparent_bg=False, shading=True, flat=False, format="PNG", debugText=""):
        tex = ImageSource(ImageSourceType.MAP_IMAGE, None, width, height, extent, dataExtent, transparent_bg, format, debugText)
        return self._indexTex(tex, opacity, shading, flat)

    def getLayerImageIndex(self, layerids, width, height, extent, dataExtent=None, opacity=1, transparent_bg=False, shading=True, flat=False, format="PNG", debugText=""):
        tex = ImageSource(ImageSourceType.LAYER_IMAGE, layerids, width, height, extent, dataExtent, transparent_bg, format, debugText)
        return self._indexTex(tex, opacity, shading, flat)

    def getImageFileIndex(self, path, opacity=1, transparent_bg=False, shading=True, flat=False, doubleSide=False):
        tex = ImageSource(ImageSourceType.IMAGE_FILE, src=path, transparent_bg=transparent_bg)
        return self._indexTex(tex, opacity, shading, flat, doubleSide)

    def getSpriteImageIndex(self, path_url, opacity=1):
        tex = ImageSource(ImageSourceType.IMAGE_FILE, src=path_url, transparent_bg=True)
        m = Material(MaterialType.SPRITE_IMAGE, opacity=opacity, options=tex)
        return self._index(m)

    def getMarkerImageIndex(self, source, opacity=1):
        if source.startswith("qgs:"):
            srcType = ImageSourceType.QGIS_SYMBOL
        else:
            srcType = ImageSourceType.IMAGE_FILE

        tex = ImageSource(srcType, src=source, transparent_bg=True, format="SVG", mapLayerId=self.layer.layerId)
        m = Material(MaterialType.MARKER, opacity=opacity, options=tex)
        return self._index(m)

    def build(self, index, filepath=None, url=None, base64=False):
        """
        @return {MaterialData}
        """
        mtl = self._list[index]

        mtl_type = self.defaultMaterialType if mtl.type == MaterialType.DEFAULT_MESH else mtl.type
        m = {"type": mtl_type}

        if mtl_type in (MaterialType.MESH_METAL, MaterialType.MESH_CLAY):
            m["type"] = MaterialType.MESH_STANDARD
            m["metalness"] = 0.65 if mtl_type == MaterialType.MESH_METAL else 0
            m["roughness"] = 0.3 if mtl_type == MaterialType.MESH_METAL else 0.9

        if isinstance(mtl.options, ImageSource):
            tex = mtl.options
            if mtl.type in (MaterialType.SPRITE_IMAGE, MaterialType.MARKER) and tex.src.startswith(("http:", "https:")):
                url = tex.src
                filepath = None
            else:
                imgIndex = self.imageManager.getIndex(tex)

            img = {}
            if url is None:
                if base64:
                    img["base64"] = self.imageManager.dataUri(imgIndex)
                else:
                    img["binary"] = BinaryContainer(self.imageManager.imageBytes(imgIndex), "I8")

                    fmt = self.imageManager.imageFormat(imgIndex)
                    if fmt == "SVG":
                        fmt += "+XML"
                    img["format"] = fmt
            else:
                img["url"] = url
                if filepath:
                    self.imageManager.write(imgIndex, filepath)

            if mtl.type == MaterialType.MARKER:
                if tex.type == ImageSourceType.QGIS_SYMBOL:
                    img["stroke"] = hasStroke(symbolFromImageSource(tex))
                    img["center"] = [0.5, 0]

                elif tex.type == ImageSourceType.IMAGE_FILE and tex.src.startswith("svg:"):
                    meta = builtinMarkerMetadata().get(tex.src[4:], {})
                    img["stroke"] = bool(meta.get("stroke"))
                    img["center"] = meta.get("center", [0.5, 0])

            m["image"] = img        # as {MaterialImageData}

            if tex.transparent_bg:
                m["t"] = 1

        else:
            m["c"] = int(mtl.color, 16)

            match mtl.type:
                case MaterialType.POINT:
                    size = mtl.options[0]
                    m["s"] = size

                case MaterialType.LINE:
                    dashed = mtl.options[0]
                    m["dashed"] = dashed

                case MaterialType.LINE_MESH:
                    thickness, dashed = mtl.options
                    m["thickness"] = thickness
                    m["dashed"] = dashed

        if mtl.opacity < 1:
            m["o"] = mtl.opacity

        if mtl.flat:
            m["flat"] = 1

        if mtl.doubleSide:
            m["ds"] = 1

        return m

    def buildAll(self, assetDestination=None, base64=False):
        mList = []
        for i, mtl in enumerate(self._list):
            filepath = url = None

            if assetDestination and mtl.type in (MaterialType.SPRITE_IMAGE, MaterialType.MARKER):
                tex = mtl.options
                path_url = tex.src
                if not path_url.startswith("http:") and not path_url.startswith("https:"):
                    ext = os.path.splitext(path_url)[1].lower()
                    tail = f"{i}{ext}"
                    filepath = assetDestination.path(tail)
                    url = assetDestination.url(tail)

            m = self.build(i, filepath, url, base64)
            mList.append(m)
        return mList
