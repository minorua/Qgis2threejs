# -*- coding: utf-8 -*-
# (C) 2014 Minoru Akagi
# SPDX-License-Identifier: GPL-2.0-or-later

import json
from qgis.PyQt.QtCore import QVariant

from ...const import PropertyID as PID
from ...geometry import VectorGeometry
from ....conf import DEBUG_MODE
from ....utils.basic import parseInt


def json_default(o):
    if isinstance(o, QVariant):
        return repr(o)
    raise TypeError(repr(o) + " is not JSON serializable")


class FeatureBlockBuilder:
    """Generates blocks of 3D feature data from a vector layer. When the number of features is large,
        the data is divided into multiple data blocks."""

    def __init__(self, settings, vlayer, jsLayerId, assetDestination=None, useZM=VectorGeometry.NotUseZM, z_func=None, grid=None):
        self.settings = settings
        self.vlayer = vlayer
        self.jsLayerId = jsLayerId
        self.assetDestination = assetDestination
        self.useZM = useZM
        self.z_func = z_func
        self.grid = grid

        self.blockIndex = None
        self.startFIdx = None
        self.features = []

    def clone(self):
        return FeatureBlockBuilder(
            self.settings, self.vlayer, self.jsLayerId,
            self.assetDestination,
            self.useZM, self.z_func, self.grid
        )

    def setBlockIndex(self, index):
        self.blockIndex = index

    def setFeatures(self, features):
        self.features = features    # list of Feature objects

    def build(self):
        """
        @returns {FeatureBlockData | FeatureBlockDataRef}
        """
        be = self.settings.baseExtent()
        obj_geom_func = self.vlayer.ot.geometry
        mapTo3d = self.settings.mapTo3d()

        feats = []
        for f in self.features:
            d = {}
            d["geom"] = obj_geom_func(f, f.geometry(self.z_func, mapTo3d, self.useZM, be, self.grid))

            if f.material is not None:
                d["mtl"] = f.material
            elif f.model is not None:
                d["model"] = f.model

            if f.attributes is not None:
                d["prop"] = f.attributes

            text = f.prop(PID.LBLTXT)
            if text is not None and text != "":
                d["lbl"] = str(text)
                d["lh"] = f.prop(PID.LBLH)

            if f.hasProp(PID.DLY):
                delay = parseInt(f.prop(PID.DLY))
                duration = parseInt(f.prop(PID.DUR))
                d["anim"] = {
                    "delay": delay,
                    "duration": duration
                }

            feats.append(d)

        data = {
            "type": "block",
            "layer": self.jsLayerId,
            "block": self.blockIndex,
            "features": feats,
            "featureCount": len(feats),
            "startIndex": self.startFIdx
        }

        if self.assetDestination:
            tail = f"{self.blockIndex}.json"
            with open(self.assetDestination.path(tail), "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2 if DEBUG_MODE else None, default=json_default)

            return {
                "url": self.assetDestination.url(tail),
                "featureCount": len(feats)
            }

        else:
            return data
