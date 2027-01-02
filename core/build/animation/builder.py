# -*- coding: utf-8 -*-
# (C) 2026 Minoru Akagi
# SPDX-License-Identifier: GPL-2.0-or-later

from copy import deepcopy
import re

from qgis.PyQt.QtCore import QUrl

from ..vector.layer import VectorLayer
from ...exportsettings import deepcopyExcept, ExportSettings


def buildAnimationData(settings, warning_log):
    d = settings.get(ExportSettings.KEYFRAMES, {})

    return {
        "tracks": deepcopyExcept(list(settings.enabledValidTracks(warning_log=warning_log)), ["name", "text"])
    }


def buildFlyThroughData(settings, track):
    layer = settings.getLayer(track.get("data", {}).get("layerId"))
    if not layer:
        return {}

    z_func = lambda x, y: 7
    useZM = False

    lines = []
    vl = VectorLayer(layer, settings, materialManager=None, modelManager=None)
    for f in vl.features():
        geom = f.geometry(z_func, settings.mapTo3d(), useZM)
        lines += geom.toList(flat=True)

    d = deepcopy(track)
    d["lines"] = lines
    return d


def buildNarrations(settings, indent=2, indent_width=2, warning_log=None):
    s = " " * indent_width
    pattern = re.compile("<img.+?src=[\"|\'](.+?)[\"|\'].*?>", re.IGNORECASE)
    img_dir = "./data/{}/img/".format(settings.outputFileTitle())

    d = []
    files = set()
    for track in settings.enabledValidTracks(warning_log=warning_log):
        for k in track.get("keyframes", []):
            nar = k.get("narration")
            if not nar:
                continue

            content = nar["text"]
            for url in pattern.findall(content):
                if url.startswith("file://"):
                    u = QUrl(url)
                    content = content.replace(url, img_dir + u.fileName())
                    files.add(u.toLocalFile())

            content = "\n".join(map(lambda r: s * (indent + 1) + r, content.split("\n")))
            html = '{}<div id="{}" class="narcontent">\n{}\n{}</div>'.format(s * indent, nar["id"], content, s * indent)
            d.append(html)

    return {
        "html": "\n".join(d),
        "files": list(files)
    }
