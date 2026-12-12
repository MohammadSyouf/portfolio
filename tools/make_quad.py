"""Build public/models/quad.glb: the LLM-project quadcopter for the exploded view.

A hybrid of two sources:
  * Frame from a third-party CAD assembly of the DJI F450 (tools/source/f450/,
    not committed; see tools/README.md): arms, centre plates, motors,
    propellers and landing gear. These match the real airframe in the photo.
  * Avionics from the Sculta script sculpt/quad.sculta: the PX4 flight
    controller, the GPS mast and puck, and the Jetson Nano box. The CAD file's
    own avionics (Naza flight controller, PMU, LED, puck GPS), the Zenmuse
    gimbal and GoPro camera, the battery, ESCs, cables and fasteners are
    dropped: they are not on the real drone, or are too small to read.

Output layout (what src/projects/QuadScene.tsx expects): glTF, metres, Y up,
+X forward. Every part is a direct child of the scene, named with the prefixes
in src/content.ts (quadParts), and its geometry is centred on its own node
translation, so the exploded view can move each part outwards from the hub.

Usage (from the repo root; needs the Python env in tools/README.md and npm ci):
    tools/.venv/Scripts/python tools/make_quad.py
It runs Sculta and gltf-transform (meshopt) itself.
"""
from __future__ import annotations

import math
import re
import subprocess
import sys
from pathlib import Path

import cascadio
import numpy as np
import trimesh

ROOT = Path(__file__).resolve().parent.parent
STEP = ROOT / 'tools/source/f450/Parts/F450.stp'
CACHE = ROOT / 'tools/.cache'
OUT = ROOT / 'public/models/quad.glb'
NODE = Path('D:/tools/node/node.exe') if Path('D:/tools/node/node.exe').exists() else Path('node')

# Colours follow the photo: red front arms and props, white rear arms and gear.
RED = (0.70, 0.10, 0.17)
PROP_RED = (0.78, 0.12, 0.18)
WHITE = (0.92, 0.92, 0.90)
PLATE = (0.20, 0.21, 0.22)
MOTOR = (0.12, 0.12, 0.13)

# CAD (Z up, forward = -X) -> glTF (Y up, forward = +X): turn 180 deg about Z,
# then Z up -> Y up. (x, y, z) -> (-x, z, y).
CAD_TO_GLTF = np.array([[-1, 0, 0, 0], [0, 0, 1, 0], [0, 1, 0, 0], [0, 0, 0, 1]], float)


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def material(rgb, metallic=0.0, roughness=0.5):
    # The colours above are sRGB, as Sculta takes them; glTF wants linear.
    return trimesh.visual.material.PBRMaterial(
        baseColorFactor=[*(srgb_to_linear(c) for c in rgb), 1.0], metallicFactor=metallic, roughnessFactor=roughness
    )


def world_meshes(scene: trimesh.Scene, transform=None):
    """(node name, mesh in world coordinates) for every geometry node."""
    for name in scene.graph.nodes_geometry:
        T, geom = scene.graph[name]
        m = scene.geometry[geom].copy()
        m.apply_transform(T)
        if transform is not None:
            m.apply_transform(transform)
        yield name, m


def family(name: str) -> str:
    """CAD node name without the instance suffixes cascadio adds."""
    key = re.sub(r'_[0-9a-f]{6}$', '', name)
    return re.sub(r'(_\d+)+$', '', key)


def corner(m: trimesh.Trimesh) -> str:
    """front/rear + left/right of a part's centre (glTF: +X forward, -Z left)."""
    c = m.bounds.mean(0)
    return ('front' if c[0] > 0 else 'rear') + '_' + ('left' if c[2] < 0 else 'right')


def cad_parts():
    CACHE.mkdir(parents=True, exist_ok=True)
    raw = CACHE / 'f450_raw.glb'
    if not STEP.exists():
        sys.exit(f'missing {STEP}: unpack the F450 CAD archive there (see tools/README.md)')
    # Tolerances are in the STEP's units (mm): coarse enough for a web model.
    cascadio.step_to_glb(str(STEP), str(raw), tol_linear=0.4, tol_angular=0.6)
    scene = trimesh.load(raw)

    groups: dict[str, list[trimesh.Trimesh]] = {}
    for name, m in world_meshes(scene, CAD_TO_GLTF):
        fam = family(name)
        if fam.startswith('15. BRAZO'):
            kind = 'arm'
        elif fam.startswith('18. MOTOR'):
            kind = 'motor'
        elif fam == '=>[0:1:1:8]':  # the propellers (unnamed in the STEP)
            kind = 'prop'
        elif fam.startswith('14. PATA'):
            kind = 'gear'
        elif fam.startswith('1. SOPORTE INFERIOR'):
            groups.setdefault('plate_bottom', []).append(m)
            continue
        elif fam.startswith('5. SOPORTE SUPERIOR'):
            groups.setdefault('plate_top', []).append(m)
            continue
        else:
            continue  # avionics, gimbal, camera, battery, ESCs, cables, fasteners
        groups.setdefault(f'{kind}_{corner(m)}', []).append(m)

    colours = {
        'arm_front': (RED, 0.0, 0.45), 'arm_rear': (WHITE, 0.0, 0.5),
        'motor': (MOTOR, 0.8, 0.35), 'prop': (PROP_RED, 0.0, 0.4),
        'gear': (WHITE, 0.0, 0.55), 'plate': (PLATE, 0.0, 0.6),
    }
    parts = {}
    for name, meshes in groups.items():
        m = trimesh.util.concatenate(meshes)
        key = next(k for k in colours if name.startswith(k))
        rgb, metal, rough = colours[key]
        m.visual = trimesh.visual.TextureVisuals(material=material(rgb, metal, rough))
        parts[name] = m
    return parts


def sculta_avionics():
    """The PX4 flight controller, GPS mast and puck, and Jetson Nano from Sculta."""
    out = CACHE / 'quad_sculta.glb'
    subprocess.run([str(NODE), str(ROOT / 'node_modules/sculta-3d/bin/sculta.mjs'), 'eval', '--strict',
                    '--scene', '--out', str(out), str(ROOT / 'sculpt/quad.sculta')], check=True,
                   stdout=subprocess.DEVNULL)
    scene = trimesh.load(out)
    # Sculta's frame is thinner than the F450's: its top plate is at 20 mm, the
    # CAD's at 39 mm; its plate bottom is at -2 mm, the CAD's at -1 mm.
    lift = {'flight_controller': 0.019, 'gps_mast': 0.019, 'gps_puck': 0.019, 'jetson_nano': 0.008}
    parts = {}
    for name, m in world_meshes(scene):
        if name in lift:
            m.apply_translation([0, lift[name], 0])
            parts[name] = m
    missing = set(lift) - set(parts)
    if missing:
        sys.exit(f'sculpt/quad.sculta lacks {sorted(missing)}')
    return parts


def main():
    parts = {**cad_parts(), **sculta_avionics()}
    scene = trimesh.Scene()
    for name in sorted(parts):
        m = parts[name]
        c = m.bounds.mean(0)
        m.apply_translation(-c)
        T = np.eye(4)
        T[:3, 3] = c
        scene.add_geometry(m, node_name=name, geom_name=name, transform=T)
        print(f'{name:26s} faces={len(m.faces):6d} centre_mm={np.round(c * 1000).astype(int)}')

    raw = CACHE / 'quad_hybrid.glb'
    scene.export(raw, include_normals=True)
    gltf = ROOT / 'node_modules/@gltf-transform/cli/bin/cli.js'
    subprocess.run([str(NODE), str(gltf), 'optimize', str(raw), str(OUT), '--compress', 'meshopt',
                    '--flatten', 'false', '--join', 'false', '--instance', 'false',
                    '--palette', 'false', '--simplify', 'true', '--simplify-error', '0.001'],
                   check=True, stdout=subprocess.DEVNULL)
    print(f'{OUT.relative_to(ROOT)}: {OUT.stat().st_size / 1024:.0f} KB')


if __name__ == '__main__':
    main()
