"""Produce the web mesh and two matched Cycles diffuse light maps."""
from pathlib import Path
import sys
import math
import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import court

assert bpy.app.background
scene = court.setup()
size = 1536
scene.cycles.samples = 40
scene.cycles.use_adaptive_sampling = False
objects = [o for o in scene.objects if o.type=='MESH']
groups = [[],[],[]]
for ob in objects:
    if ob.active_material.name.startswith('Goal'):
        groups[2].append(ob)
    elif ob.name == 'Pavement':
        groups[0].append(ob)
    else:
        groups[1].append(ob)


def select(objects):
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objects:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


atlases = []
for group,name,region in zip(groups,['Court','Wall','Stand'],
        [(0,0,.586,.72),(.59,0,.41,1),(0,.726,.585,.274)]):
    select(group)
    bpy.ops.object.convert(target='MESH')
    if len(group)>1:
        bpy.ops.object.join()
    mesh = bpy.context.object
    mesh.name = name
    atlases.append(mesh)
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    layers = mesh.data.uv_layers
    assert len(layers) == 1
    layers.new(name='Irradiance')
    layers.active_index = 1
    layers[0].active_render = True
    if name == 'Court':
        # Only the top of the paving receives light. Keep the other faces out of its UVs.
        for face in mesh.data.polygons:
            if face.normal.z < .99:
                for i in face.loop_indices:
                    layers[1].data[i].uv = (.5,.5)
    else:
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=.006,margin_method='FRACTION',scale_to_bounds=True)
        bpy.ops.object.mode_set(mode='OBJECT')
    x,y,w,h = region
    for loop in layers[1].data:
        u,v = loop.uv
        loop.uv = x+.004+u*(w-.008), y+.004+v*(h-.008)
    layers.active_index = 0
    print(name,len(mesh.data.polygons),flush=True)

select(atlases)
bpy.ops.export_scene.gltf(filepath=str(court.ASSETS/'court.glb'),export_animations=False,
    export_format='GLB',use_selection=True,export_texcoords=True,export_materials='EXPORT')
sun = next(o for o in scene.objects if o.type=='LIGHT')
materials = {m for ob in atlases for m in ob.data.materials}
target = bpy.data.images.new('Irradiance',width=size,height=size,alpha=False,float_buffer=True)
target.colorspace_settings.name = 'Non-Color'
for mat in materials:
    nodes = mat.node_tree.nodes
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = target
    nodes.active = tex

def diffuse(pass_name):
    sun.hide_render = pass_name=='DIRECT'
    print('Baking',pass_name,flush=True)
    bpy.ops.object.bake(type='DIFFUSE',pass_filter={pass_name},margin=4,margin_type='EXTEND',
        use_clear=True,uv_layer='Irradiance')
    rgba = np.empty(size*size*4,dtype='f')
    target.pixels.foreach_get(rgba)
    buffer = rgba.reshape(size,size,4)[:,:,:3].copy()
    assert np.isfinite(buffer).all() and buffer.max()>.01
    print(pass_name,buffer.mean(axis=(0,1)),buffer.max(),flush=True)
    # Low frequency light. Keep the filter inside each island's bleed margin.
    for axis in [0,1]:
        buffer = sum(np.roll(buffer,i,axis)*k for i,k in zip([-2,-1,0,1,2],[1,4,6,4,1]))/16
    return buffer


def save(name,rgb):
    image = bpy.data.images.new(name,width=size,height=size,alpha=False)
    image.colorspace_settings.name = 'Non-Color'
    rgba = np.ones((size,size,4),dtype='f')
    x = np.clip(rgb/1.5,0,1)
    rgba[:,:,:3] = np.where(x <= .0031308, 12.92*x, 1.055*x**(1/2.4)-.055)
    image.pixels.foreach_set(rgba.ravel())
    image.file_format = 'PNG'
    image.filepath_raw = str(court.ASSETS/name)
    image.save()


sky = diffuse('DIRECT')
bounce = diffuse('INDIRECT')
save('sky-only.png',sky)
save('indirect.png',sky+bounce)
