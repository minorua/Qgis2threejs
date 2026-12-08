# -*- coding: utf-8 -*-
# (C) 2014 Minoru Akagi
# SPDX-License-Identifier: GPL-2.0-or-later
# begin: 2014-01-16

from threading import Lock
import traceback

from qgis.core import QgsApplication
from qgis.PyQt.QtCore import QObject, pyqtSignal, pyqtSlot

from ..const import LayerType
from ..exportsettings import BuildDEMOptions, ExportSettings, Layer
from .exceptions import BuilderError
from .datamanager.image import ImageManager
from .dem.builder import DEMLayerBuilder
from .vector.builder import VectorLayerBuilder
from ...utils.basic import noop
from ...utils.js import int_color
from ...utils.logging import logger


LayerBuilderFactory = {
    LayerType.DEM: DEMLayerBuilder,
    LayerType.POINT: VectorLayerBuilder,
    LayerType.LINESTRING: VectorLayerBuilder,
    LayerType.POLYGON: VectorLayerBuilder
}


class ThreeJSBuilder(QObject):

    # signals - builder to controller interface
    dataReady = pyqtSignal(dict)
    taskCompleted = pyqtSignal()
    taskFailed = pyqtSignal(str, str)                 # target ("scene" or layer name), traceback or message
    taskWarning = pyqtSignal(str, str)                # target ("scene" or layer name), message
    taskAborted = pyqtSignal()
    progressUpdated = pyqtSignal(int, int, str)       # current, total, msg

    readyToQuit = pyqtSignal()

    def __init__(self, parent, progress=None, log=None, isInUiThread=True):
        super().__init__(parent)

        self.progress = progress or self._progress
        self.log = log or noop

        self._aborted = False
        self._isInUiThread = isInUiThread
        self._lock = Lock()

        self.currentProgress = 0

    def _progress(self, current, total=100, msg=""):
        total = total or 100
        self.currentProgress = int(current / total * 100)
        self.progressUpdated.emit(current, total, msg)

    @property
    def aborted(self):
        if self._isInUiThread:
            QgsApplication.processEvents()
            return self._aborted

        with self._lock:
            return self._aborted

    @aborted.setter
    def aborted(self, value):
        with self._lock:
            if self._aborted != value:
                self._aborted = value
                logger.debug(f"ThreeJSBuilder: aborted={self._aborted}.")

    def abort(self):
        self.aborted = True

    @pyqtSlot()
    def quit(self):
        # break circular references
        self.log = noop
        self.progress = noop

        # move to the main thread
        self.moveToThread(QgsApplication.instance().thread())
        self.readyToQuit.emit()

    @pyqtSlot(ExportSettings)
    def buildSceneSlot(self, settings):
        self.aborted = False

        try:
            data = self.buildScene(settings)
            if data:
                self.dataReady.emit(data)

        except BuilderError as e:
            self.taskFailed.emit("scene", str(e))

        except Exception as _:
            self.taskFailed.emit("scene", traceback.format_exc())

        else:
            self.taskCompleted.emit()

    @pyqtSlot(Layer, object, ExportSettings)
    def buildLayerSlot(self, layer, buildOptions: BuildDEMOptions | None, settings):
        self.aborted = False

        try:
            layerBuilder = self._layerBuilder(layer, settings, buildOptions, self.progress)

            data = layerBuilder.build()
            if data:
                if not settings.requiresJsonSerializable:
                    data["_jsonbinary"] = True      # TODO: do this in layer builder.build()?
                self.dataReady.emit(data)

                for buildTask in layerBuilder.buildTasks():
                    if self.aborted:
                        self.taskAborted.emit()
                        return

                    data = buildTask.build()
                    if data:
                        if not settings.requiresJsonSerializable:
                            data["_jsonbinary"] = True      # TODO: do this in layer builder.build()?
                        data["_progress"] = self.currentProgress
                        self.dataReady.emit(data)

        except BuilderError as e:
            self.taskFailed.emit(layer.name, str(e))

        except Exception as _:
            self.taskFailed.emit(layer.name, traceback.format_exc())

        else:
            self.taskCompleted.emit()

    @pyqtSlot(str, Layer, int, int, int, bool, ExportSettings)
    def buildTileSlot(self, url, layer, level, x, y, onlyMaterial, settings):
        try:
            builder = self._layerBuilder(layer, settings)

            data = builder.buildTile(url, level, x, y, onlyMaterial)
            if data:
                if not settings.requiresJsonSerializable:
                    data["_jsonbinary"] = True
                self.dataReady.emit(data)

        except BuilderError as e:
            self.taskFailed.emit(layer.name, str(e))

        except Exception as _:
            self.taskFailed.emit(layer.name, traceback.format_exc())

        else:
            self.taskCompleted.emit()

    def buildScene(self, settings):
        be = settings.baseExtent()
        mapTo3d = settings.mapTo3d()

        p = {
            "baseExtent": {
                "cx": be.center().x(),
                "cy": be.center().y(),
                "width": be.width(),
                "height": be.height()
            },
            "origin": {
                "x": mapTo3d.origin.x(),
                "y": mapTo3d.origin.y(),
                "z": mapTo3d.origin.z()
            },
            "zScale": mapTo3d.zScale
        }

        sp = settings.sceneProperties()
        p["light"] = "point" if sp.get("radioButton_PtLight") else "directional"

        if sp.get("groupBox_Fog"):
            d = sp["slider_Fog"]
            p["fog"] = {
                "color": int_color(sp["colorButton_Fog"]),
                "density": (d * d + 0.2) * 0.0002 / be.width()
            }

        if settings.needsProjString():
            crs = settings.crs
            p["proj"] = crs.toProj()

        self.log(f"[scene] Z scale: {mapTo3d.zScale}")

        return {
            "type": "scene",
            "properties": p
        }

    def _layerBuilder(self, layer, settings, buildOptions=None, progress=None):
        imageManager = ImageManager(settings.mapSettings)

        def log(msg, warning=False):
            if warning:
                self.taskWarning.emit(layer.name, msg)

            self.log(f"[{layer.name}] {msg}", warning)

        return LayerBuilderFactory.get(layer.type, VectorLayerBuilder)(layer, settings, imageManager, buildOptions, progress=progress, log=log)
