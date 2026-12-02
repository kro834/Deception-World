"""Bake the ASTRA-18 scale. Rows are four finishes × three jaw positions.

Blender -b --factory-startup -t 4 --python-exit-code 1 -P \
  scripts/blender/teloboros_nanites.py -- public/teloboros-saga/astra18-cells.webp
"""
from math import acos, pi
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from nanite_forge import duplicate_tree, material, outline, palette, pivot, plate, polygon, scaled


CELL = 64
PITCH = 2.35
FINISHES = [
    ("Glacier", (0.035, 0.66, 1.0)),
    ("Carmine", (0.95, 0.025, 0.11)),
    ("Amber", (1.0, 0.45, 0.055)),
    ("Iris", (0.48, 0.105, 1.0)),
]


def scale_cell(root, finish, tint, closure):
    m = palette(finish, tint)
    trim = m["silver"] if finish == "Iris" else m["gold"]
    enamel = material(f"{finish} ceramic enamel", tuple(0.64 * c for c in tint),
                      metal=0.30, rough=0.20, emit=0.08, coat=0.3)
    recess = material("Recess below the overlapping scales", (0.017, 0.032, 0.070),
                      metal=0.35, rough=0.37)
    # A raised keel and a visibly different underside make half-rolls readable.
    base = [(0, -0.62), (0.37, -0.28), (0.35, 0.29), (0, 0.53),
            (-0.35, 0.29), (-0.37, -0.28)]
    polygon("Keel", root, [(scaled(base, 0.78), -0.22), (base, -0.06),
            (scaled(base, 0.9), 0.085)], [m["back"], trim, m["silver"]], 0.023)
    plate("Lower shoe", root, scaled(base, 0.70), -0.222, 0.045, m["back"])
    for side in (-1, 1):
        rail = [(0.045, -0.37), (0.115, -0.28), (0.115, 0.20), (0.045, 0.31)]
        rail = [(side * x, y) for x, y in rail]
        plate("Rear contact rail", root, rail if side > 0 else rail[::-1], -0.254, 0.025, trim)
    ring = outline(9, 0.321, pi / 2)
    plate("Crown seat", root, ring, 0.123, 0.088, trim)
    plate("Insulated crown", root, scaled(ring, 0.82), 0.171, 0.037, m["back"])
    polygon("Optical core", root, [(scaled(ring, 0.66), 0.182),
            (scaled(ring, 0.34), 0.254)], [m["signal"], m["glass"], m["die"], enamel])
    # Three swept jaws echo the chest spiral. Each jaw slides inward and rolls
    # about its own hinge, leaving the centre and its optical facets exposed.
    for k in range(3):
        socket = pivot("Hinge socket", root)
        socket.rotation_euler.z = k * 2 * pi / 3
        jaw = pivot("Scale hinge", socket, (0.19 + 0.21 * (1 - closure), -0.015, 0.06))
        jaw.rotation_euler = (0.44 * (1 - closure), -0.60 * (1 - closure),
                              -0.42 + 2.05 * closure)
        leaf = [(-0.095, -0.165), (0.14, -0.22), (0.45, -0.12),
                (0.63, 0.23), (0.55, 0.55), (0.32, 0.33), (0.08, 0.20), (-0.10, 0.08)]
        polygon("Swept jaw and contact lip", jaw, [(scaled(leaf, 0.92), -0.04),
                (leaf, 0.038), (scaled(leaf, 0.93), 0.111)], [trim, m["back"], m["silver"]], 0.016)
        cap = [(x * 0.78 + 0.02, y * 0.80 + 0.009) for x, y in leaf]
        crest = [(0.20 + x * 0.53, 0.047 + y * 0.60) for x, y in cap]
        polygon("Faceted enamel scale", jaw, [(cap, 0.108), (crest, 0.223)],
                [enamel, recess, enamel, m["glass"]])
        plate("Engraved gap", jaw, [(0.09, -0.055), (0.24, -0.062), (0.47, 0.074),
              (0.455, 0.105), (0.205, -0.018), (0.091, -0.022)], 0.225, 0.012, recess, 0.003)
        plate("Luminous registration line", jaw, [(0.21, 0.02), (0.30, 0.016),
              (0.45, 0.15), (0.43, 0.20)], 0.224, 0.014, m["signal"], 0.003)
        bolt = plate("Pivot head", jaw, outline(8, 0.072), 0.133, 0.052, m["silver"])
        bolt.location.y = -0.046


def bake(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 32
    scene.cycles.seed = 18
    scene.render.film_transparent = True
    scene.render.resolution_x = 7 * CELL
    scene.render.resolution_y = 12 * CELL
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.quality = 92
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.world = bpy.data.worlds.new("Soft sky")
    scene.world.use_nodes = True
    sky = scene.world.node_tree.nodes.get("Background")
    sky.inputs[0].default_value = (0.54, 0.66, 0.84, 1)
    sky.inputs[1].default_value = 0.28
    camera = bpy.data.cameras.new("Atlas orthographic")
    camera.type = "ORTHO"
    camera.ortho_scale = 12 * PITCH
    scene.camera = bpy.data.objects.new("Atlas orthographic", camera)
    bpy.context.collection.objects.link(scene.camera)
    scene.camera.location = (3 * PITCH, -5.5 * PITCH, 15)
    for name, axis, power, color in [
        ("Porcelain key", (-0.38, 0.61, 1), 3.0, (1, 0.92, 0.84)),
        ("Blue rim", (0.55, -0.38, 0.75), 2.1, (0.65, 0.85, 1)),
        ("Back catch", (0.67, 0.12, -0.7), 1.6, (0.84, 0.73, 1)),
    ]:
        light = bpy.data.lights.new(name, "SUN")
        light.energy, light.color, light.angle = power, color, 0.32
        obj = bpy.data.objects.new(name, light)
        bpy.context.collection.objects.link(obj)
        obj.rotation_euler = (-Vector(axis)).to_track_quat("-Z", "Y").to_euler()
    for tone, (name, tint) in enumerate(FINISHES):
        for jaw in range(3):
            master = pivot(f"{name} jaw {jaw}", None, (0, -(tone * 3 + jaw) * PITCH, 0))
            scale_cell(master, name, tint, jaw / 2)
            for column in range(7):
                obj = master if column == 0 else duplicate_tree(master)
                obj.location.x = column * PITCH
                obj.rotation_euler.y = acos(column / 3 - 1)
    path.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(path.resolve())
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    bake(Path(sys.argv[sys.argv.index("--") + 1]))
