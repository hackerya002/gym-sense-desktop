"""2000s movable school basketball stand. Blender metres, rim faces -Y."""
from math import cos, sin, tau
from pathlib import Path

import bpy
from mathutils import Vector


def material(name, roughness, metallic=0, color=None):
    m = bpy.data.materials.new("Goal " + name)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if color:
        bsdf.inputs['Base Color'].default_value = (*color, 1)
    else:
        image = nodes.new('ShaderNodeTexImage')
        path = Path(__file__).parent / "assets" / ("hoop-" + name + ".jpg")
        image.image = bpy.data.images.load(str(path.resolve()), check_existing=True)
        m.node_tree.links.new(image.outputs['Color'], bsdf.inputs['Base Color'])
    return m


def block(name, center, dims, mat, bevel=.002, top=None, plank=False):
    dx, dy, dz = dims
    verts = [(i*w/2, j*d/2, h) for (w, d), h in
             [((dx, dy), -dz/2), (top or (dx, dy), dz/2)]
             for i, j in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    mesh = bpy.data.meshes.new(name)
    faces = [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    mesh.from_pydata(verts, [], faces)
    uv = mesh.uv_layers.new(name="UVMap")
    for face, (i,j) in zip(mesh.polygons, [(0,1),(0,1),(0,2),(1,2),(0,2),(1,2)]):
        for k in face.loop_indices:
            v = verts[mesh.loops[k].vertex_index]
            if plank:
                z = (center[2] + v[2] - 2.90)/1.05
                u = .5 + v[0]/1.8
                if i == 1:
                    u += (.04 + v[1]) * (1 if u == 0 else -1)
                elif j == 1:
                    z += (.04 + v[1]) * (1 if v[2] < 0 else -1)
                xy = (u, .5 * (z + (face.index == 2)))
            else:
                xy = (.5 + v[i]/dims[i], .5 + v[j]/dims[j])
            uv.data[k].uv = xy
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = center
    mesh.materials.append(mat)
    edge = obj.modifiers.new('Rounded welds', 'BEVEL')
    edge.width = min(bevel, .35 * min(dims))
    edge.segments = 2
    edge.harden_normals = True
    return obj


def beam(a, b, width, depth, mat):
    axis = Vector(b) - Vector(a)
    obj = block("Square tube", (Vector(a) + Vector(b))/2, (width, depth, axis.length), mat)
    obj.rotation_euler = axis.to_track_quat('Z','Y').to_euler()
    return obj


def rod(a, b, radius, mat, sides=12):
    axis = Vector(b) - Vector(a)
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=radius, depth=axis.length,
                                       location=(Vector(a)+Vector(b))/2)
    obj = bpy.context.object
    obj.name = "Pin" if sides == 6 else "Pipe"
    obj.rotation_euler = axis.to_track_quat('Z','Y').to_euler()
    obj.data.materials.append(mat)
    if sides > 6:
        for p in obj.data.polygons:
            p.use_smooth = len(p.vertices) == 4


def build():
    paint = material('steel', .5, .08)
    iron = material('iron', .47, .4)
    stone = material('stone', .9)
    board = material('planks', .57)
    bolt = material('fasteners', .4, .52, (.105, .076, .048))
    rope = material('frayed string', .93, 0, (.6, .47, .32))

    # Front pedestal and removable ballast, sitting flat on the court.
    block("Plinth", (0,3.06,.11), (1.08,2.08,.22), paint, .006)
    block("Toe", (0,1.96,.27), (1.08,.12,.54), paint, .005)
    block("Flared foot", (0,1.96,.815), (1.05,.12,.55), paint, .005, (.25,.12))
    block("Upright", (0,1.96,1.70), (.25,.12,1.24), paint, .004)
    block("Column cap", (0,1.96,2.32), (.25,.16,.018), bolt)
    block("Tie plate", (0,3.16,.302), (1.075,.64,.164), paint, .005)
    for y, length in [(2.43,.79), (3.79,.61)]:
        block("Ballast", (0,y,.292), (1.045,length,.144), stone, .012)
    for x in (-.097,.097):
        block("Vertical seam", (x,1.896,1.44), (.012,.01,1.73), paint)
        for z in (.65,1.075,2.25):
            rod((x,1.894,z),(x,1.88,z),.012,bolt,6)

    # Dogleg cantilever, twin rear stays and threaded tensioners.
    beam((0,2.46,2.105), (0,1.19,2.88), .19,.148, paint)
    beam((0,1.23,2.87), (0,.423,3.038), .184,.145, paint)
    for x in (-.08,.08):
        beam((x,2.27,2.25),(x,1.98,2.62),.032,.036, paint)
        beam((x,1.98,2.62),(x,1.27,2.88),.032,.036, paint)
        beam((x,1.52,2.78),(x,1.54,2.655),.032,.036, paint)
    rod((-.153,2.43,2.14),(.153,2.43,2.14),.032,bolt)
    for s in (-1,1):
        a = (.121*s,2.43,2.14)
        b = (.121*s,2.91,1.23)
        c = (.393*s,3.165,.665)
        beam(a,b,.052,.045, paint)
        beam(b,c,.052,.045, paint)
        beam(b,(.10*s,3.155,.735),.036,.04, paint)
        rod((.143*s,2.43,2.14),(.158*s,2.43,2.14),.042,bolt,6)
        rod(c,(.393*s,3.28,.384),.013,bolt)
        rod((.393*s,3.19,.602),(.393*s,3.25,.458),.027,iron,6)
        block("Anchor", (.393*s,3.28,.404), (.056,.056,.054), bolt)
    for w,y,z in [(.121,2.91,1.23),(.38,3.155,.735)]:
        beam((-w,y,z),(w,y,z),.042,.045, paint)

    # Bracket behind the board and two pairs of triangulating struts.
    for z in (3.03,3.78):
        block("Back rail", (0,.455,z), (1.71,.061,.074), paint)
    for x in (-.86,-.48,.48,.86):
        block("Backing strip", (x,.437,3.425), (.057,.025,1.045), paint)
    for s in (-1,1):
        rod((.06*s,1.10,2.905),(.48*s,.455,3.78),.023,paint)
        rod((.06*s,1.02,2.94),(.78*s,.455,3.03),.018,paint)
    for i in range(8):
        z = 2.90 + (i+.5)*1.05/8
        block("Painted plank", (0,.4,z), (1.8,.05,1.05/8-.002), board, .002, plank=True)
        for x in (-.86,-.48,.48,.86):
            rod((x,.37,z),(x,.376,z),.0075,bolt,6)

    block("Rim flange", (0,.366,3.00), (.185,.018,.175), iron)
    block("Rim mount", (0,.300,3.043), (.14,.137,.014), iron)
    for s in (-1,1):
        for z in (2.94,3.065):
            rod((s*.073,.348,z),(s*.073,.361,z),.009,bolt,6)
        rod((s*.058,.355,2.94),(s*.228,-.075,3.048),.0075,iron)
        rod((s*.058,.355,2.94),(s*.138,.196,3.048),.006,iron)
    bpy.ops.mesh.primitive_torus_add(major_segments=96, minor_segments=12,
                                    major_radius=.240, minor_radius=.010, location=(0,0,3.05))
    ring = bpy.context.object
    ring.name = "Rim"
    ring.data.materials.append(iron)
    for p in ring.data.polygons:
        p.use_smooth = True
    for i in range(12):
        x,y = .239*sin(i*tau/12), -.239*cos(i*tau/12)
        rod((x,y,3.044),(x,y,3.024),.003,iron,8)
        rod((x,y,3.024),(x+.012,y,3.028),.0025,iron,8)
    for j in range(3):
        p = (0,-.240,3.047)
        for i in range(1,9+j):
            q = (.003*j+.003*sin(i+j), -.239+.003*cos(i+j), 3.047-.015*i)
            rod(p,q,.0018,rope,8)
            p = q

    inner = min(v.co.xy.length for v in ring.data.vertices)
    assert abs(inner - .230) < 1e-5 and abs(ring.location.z - 3.05) < 1e-5
