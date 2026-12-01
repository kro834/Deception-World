"""Build the three-film-frame index emblem. Blender -b -P this_file -- OUTPUT_DIRECTORY"""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

out = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def material(name, color, metallic, roughness):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    return mat


def frame(name, x, y, z, angle, metal, film):
    # One continuous solid with an actual aperture and six open sprocket holes.
    xs = [-1.0, -.91, -.71, -.61, .61, .71, .91, 1.0]
    ys = [-.64, -.50, -.34, -.12, .05, .27, .44, .64]
    holes = {(col, row) for col in (1, 5) for row in (1, 3, 5)}
    occupied = {(i, j) for i in range(7) for j in range(7)
                if (i, j) not in holes and not (i == 3 and 1 <= j <= 5)}
    vertices, faces, ids = [], [], {}

    def vert(i, j, k):
        key = (i, j, k)
        if key not in ids:
            ids[key] = len(vertices)
            vertices.append((xs[i], ys[j], .10 * k))
        return ids[key]

    for i, j in sorted(occupied):
        corners = [(i,j), (i+1,j), (i+1,j+1), (i,j+1)]
        faces.append(tuple(vert(a,b,0) for a,b in reversed(corners)))
        faces.append(tuple(vert(a,b,1) for a,b in corners))
        for edge,(dx,dy) in enumerate([(0,-1),(1,0),(0,1),(-1,0)]):
            if (i+dx, j+dy) not in occupied:
                a,b = corners[edge],corners[(edge+1)%4]
                faces.append((vert(*a,0),vert(*b,0),vert(*b,1),vert(*a,1)))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj.location = (x,y,z)
    obj.rotation_euler.z = math.radians(angle)
    obj.data.materials.append(metal)
    bevel = obj.modifiers.new("Machined edges","BEVEL")
    bevel.width, bevel.segments = .031, 3
    obj.modifiers.new("Flat plate normals","WEIGHTED_NORMAL")
    bpy.ops.mesh.primitive_cube_add(size=1)
    pane = bpy.context.object
    pane.name = name + " inset"
    pane.parent = obj
    pane.location = (0,-.03,.035)
    pane.scale = (1.24, .96, .028)
    pane.data.materials.append(film)


for name, pose, color in [
    ("Final Stage", (-.35,.38,0,22), (.94,.52,.15)),
    ("Dream", (0,.17,.17,4), (.50,.32,.79)),
    ("World", (.30,-.16,.34,-12), (.28,.77,.88)),
]:
    frame(name,*pose, material(name+" rim",color,.72,.26),
          material(name+" film",tuple(c*.26 for c in color),.45,.21))


def aim(obj, target):
    obj.rotation_euler = (Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()


for name, location, energy, size in [
    ("Large key",(-3,-3,5),480,3.0),
    ("Top edge",(1,4,4),640,2.0),
    ("Right rim",(4,-1,2),300,2.4),
]:
    bpy.ops.object.light_add(type="AREA",location=location)
    lamp = bpy.context.object
    lamp.name = name
    lamp.data.energy, lamp.data.shape, lamp.data.size = energy,"DISK",size
    aim(lamp,(0,0,0))
bpy.ops.object.camera_add(location=(.35,-2.8,7))
cam = bpy.context.object
cam.data.type, cam.data.ortho_scale = "ORTHO",3.2
aim(cam,(0,.1,.2))
scene.camera = cam
scene.world = bpy.data.worlds.new("Neutral studio")
scene.world.color=(.22,.22,.22)
scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.cycles.seed = 7
scene.render.film_transparent = True
scene.render.resolution_x, scene.render.resolution_y = 192,144
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "WEBP"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.quality = 93
scene.render.filepath = str(out / "opening-work-index.webp")
bpy.ops.wm.save_as_mainfile(filepath=str(out / "work-index.blend"))
bpy.ops.render.render(write_still=True)
