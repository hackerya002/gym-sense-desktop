"""Build and light the court in a private Blender background process."""
import sys
import math
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
import hoop

ASSETS = ROOT / 'assets'
RENDERS = ROOT / 'renders'
VIEWS = {
    'line': ((0,-5.7,1.6), (0,0,2.03), 22.2),
    'rim': ((-2.35,-2.3,2.4), (0,.28,3.345), 45),
    'stand': ((-5.45,-3.55,1.6), (0,1.45,2.06), 26),
    'court': ((7.65,-13.95,3.35), (.0,-2.15,1.08), 24),
    'paint': ((2.9,-5.95,.84), (.1,-3.45,.20), 27),
    'back': ((-3.7,6.4,1.6), (0,1.7,1.9), 23),
}


def surface(name, roughness, strength):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, link = mat.node_tree.nodes, mat.node_tree.links.new
    shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Roughness'].default_value = roughness
    color = nodes.new('ShaderNodeTexImage')
    color.image = bpy.data.images.load(str(ASSETS / (name+'.jpg')))
    link(color.outputs['Color'],shader.inputs['Base Color'])
    bump = nodes.new('ShaderNodeTexImage')
    bump.image = bpy.data.images.load(str(ASSETS / (name+'-normal.jpg')))
    bump.image.colorspace_settings.name = 'Non-Color'
    normal = nodes.new('ShaderNodeNormalMap')
    normal.inputs['Strength'].default_value = strength
    link(bump.outputs['Color'],normal.inputs['Color'])
    link(normal.outputs['Normal'],shader.inputs['Normal'])
    return mat


def yard():
    floor = surface('court',.81,.55)
    wall = surface('wall',.91,.36)
    hoop.block('Pavement',(1.1,-5,-.09),(20.8,25.6,.18),floor,0)
    def concrete(pos,dims):
        ob = hoop.block('Plaster',pos,dims,wall,.008)
        mesh = ob.data
        uv = mesh.uv_layers[0]
        for face in mesh.polygons:
            nx = face.index in [3,5]
            for i in face.loop_indices:
                x,y,z = mesh.vertices[mesh.loops[i].vertex_index].co + ob.location
                u = y if nx else x
                v = y if face.index<2 else z
                uv.data[i].uv = (u/9.6 + .31, v/2.4)
    for axis,coord in [(0,-9.40),(0,11.60),(1,7.90),(1,-17.90)]:
        def along(u, v, z, w, d, h):
            pos,dims = ((v,u,z),(d,w,h)) if axis==0 else ((u,v,z),(w,d,h))
            concrete(pos,dims)
        mid,length,count = (-5,25.6,8) if axis==0 else (1.1,21.2,7)
        along(mid,coord,1.195,length,.20,2.41)
        along(mid,coord,2.44,length,.31,.08)
        for i in range(1,count):
            at = mid-length/2 + i*length/count
            along(at,coord,1.2,.32,.44,2.4)
            along(at,coord,2.45,.38,.49,.10)


def lighting(scene):
    # Separate the solar disc so that sunlight can cast live shadows in the browser.
    env = bpy.data.images.load(str(ROOT/'source/low.hdr'))
    rgba = np.empty(len(env.pixels),'f')
    env.pixels.foreach_get(rgba)
    rgb = rgba.reshape(-1,4)[:,:3]
    rgb /= np.maximum(1, rgb.max(axis=1,keepdims=True) / 2.5)
    env.pixels.foreach_set(rgba)
    env.filepath_raw = str(ASSETS/'sky.hdr')
    env.file_format = 'HDR'
    env.save()
    world = bpy.data.worlds.new('Summer')
    scene.world = world
    world.use_nodes = True
    sky = world.node_tree.nodes.new('ShaderNodeTexEnvironment')
    sky.image = env
    bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Strength'].default_value = 1.35
    world.node_tree.links.new(sky.outputs['Color'],bg.inputs['Color'])
    bpy.ops.object.light_add(type='SUN', location=(7.70,-5.59,3.14))
    sun = bpy.context.object
    sun.rotation_euler = sun.location.to_track_quat('Z','Y').to_euler()
    sun.data.energy = 7.2
    sun.data.angle = .012
    sun.data.color = (1,.758,.52)


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 5
    scene.cycles.diffuse_bounces = 3
    scene.cycles.sample_clamp_indirect = 4
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.resolution_percentage = 100
    hoop.build()
    yard()
    lighting(scene)
    bpy.ops.object.camera_add()
    scene.camera = bpy.context.object
    scene.camera.data.clip_start = .03
    return scene


def render(scene,name,width):
    pos,target,lens = VIEWS[name]
    cam = scene.camera
    cam.location = pos
    cam.rotation_euler = (Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.lens = lens
    scene.render.resolution_x = width
    scene.render.resolution_y = round(width*9/16)
    scene.render.filepath = str(RENDERS/(name+'.png'))
    bpy.ops.render.render(write_still=True)


if __name__=='__main__':
    assert bpy.app.background
    scene = setup()
    args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    if 'preview' in args:
        scene.cycles.samples = 5
        for name in ('line','stand','court','paint'):
            render(scene,name,928)
    else:
        for name in ('stand','line','court','paint','rim','back'):
            render(scene,name,1920)
        render_camera = scene.camera
        render_camera.location = VIEWS['line'][0]
        render_camera.rotation_euler = (Vector(VIEWS['line'][1])-render_camera.location).to_track_quat('-Z','Y').to_euler()
        render_camera.data.lens = VIEWS['line'][2]
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'Court.blend'))
