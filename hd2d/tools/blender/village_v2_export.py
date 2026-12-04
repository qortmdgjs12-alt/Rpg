"""Assemble kit geometry in metres and link GLB materials to the external shared sheets."""
import json
import math
import struct
from pathlib import Path

import bpy
from mathutils import Matrix, Vector
from kit import G2B, MATERIALS, material
from village_v2_atlas import TRIM, paint

MODULES = ('wall_stone wall_timber wall_plaster roof_gable roof_corner dormer '
           'window_plain window_arch window_gothic window_lit door_home door_shop '
           'balcony awning chimney weapon_rack campfire_logs horse skull_sign torch brazier noticeboard').split()


def centered(meshes):
    points = [v.co for ob in meshes for v in ob.data.vertices]
    offset = Vector([(min(p[i] for p in points)+max(p[i] for p in points))/2 for i in (0,1)]
                    + [min(p.z for p in points)])
    for ob in meshes:
        ob.data.transform(Matrix.Translation(-offset))
    return meshes


def sheet_uv(ob, name):
    if name not in [*TRIM, 'linen', 'slate']:
        return
    size = 1024 if name == 'linen' else 2048
    uv = ob.data.uv_layers.active.data
    # Prop's planar/cylindrical projection at tile=1 yields metres; a band spans 8 m.
    lowest = min(value.uv.y for value in uv)
    origin = (2048-(TRIM.index(name)+1)*256+64) if name in TRIM else 0
    for value in uv:
        u,v = value.uv
        value.uv = ((u*32+128)/size, ((v-lowest)*32+origin)/size)


def glb(file, meshes):
    bpy.ops.object.select_all(action='DESELECT')
    for ob in meshes:
        ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(file),use_selection=True,export_format='GLB',
                              export_yup=True,export_animations=False)
    # Blender embeds textures in GLBs. Store the original geometry chunk and reference
    # the three shared PNGs by relative URI so each module doesn't duplicate them.
    blob=file.read_bytes()
    end=20+struct.unpack_from('<I',blob,12)[0]
    doc=json.loads(blob[20:end])
    sheets=[]
    for m in doc['materials']:
        key=m['name'].removeprefix('MAT_')
        sheet = 'building' if key in TRIM else key if key in ('slate','linen') else None
        if sheet:
            if sheet not in sheets:
                sheets.append(sheet)
            m['pbrMetallicRoughness']['baseColorTexture']={'index':sheets.index(sheet)}
    if sheets:
        doc['images']=[{'uri':f'../textures/{s}.png','name':'v2_'+s} for s in sheets]
        doc['textures']=[{'source':i,'sampler':0} for i in range(len(sheets))]
        doc['samplers']=[{'magFilter':9728,'minFilter':9987,'wrapS':10497,'wrapT':10497}]
    text=json.dumps(doc,separators=(',',':')).encode()
    text+=b' '*(-len(text)%4)
    data=blob[end:]
    file.write_bytes(struct.pack('<4s4I',b'glTF',2,20+len(text)+len(data),len(text),0x4e4f534a)+text+data)


def assembly(parts, forge):
    result=[]
    def add(key,x,y,z,yaw=0):
        transform=Matrix.Translation(G2B@Vector((x,y,z))) @ Matrix.Rotation(math.radians(yaw),4,'Z')
        for source in parts[key]:
            ob=source.copy()
            ob.data=source.data.copy()
            if ob.data.materials[0].name == 'MAT_brasswork':
                ob.data.materials[0] = material('ironwork')
            ob.parent=None
            ob.matrix_world=Matrix.Identity(4)
            ob.data.transform(transform)
            bpy.context.collection.objects.link(ob)
            result.append(ob)
    levels=1 if forge else 2
    for level in range(levels):
        h=level*3.2
        for side in [-1,1]:
            for col in [-1,1]:
                face='wall_stone' if level==0 else 'wall_timber'
                add(face,col,h,side*1.92,0 if side==1 else 180)
                add('wall_plaster' if level else face,side*1.92,h,col,side*90)
        add('window_arch' if forge else 'window_lit',1,h+.95,2.14)
        add('window_plain',-2.13,h+.95,.7,-90)
    add('door_shop' if forge else 'door_home',-.9,0,2.17)
    add('roof_gable',0,levels*3.2,0)
    if forge:
        add('awning',-.9,2.32,2.60)
        for x in [-1.85,.06]:
            add('torch',x,0,3.08)
        add('chimney',1.46,3.55,-.45)
        add('anvil_set',2.87,0,1.69,-12)
        add('weapon_rack',2.27,0,-.30,90)
        add('skull_sign',1.55,1.42,2.21)
        add('brazier',1.10,0,2.72)
    else:
        add('balcony',.84,3.47,2.5)
        add('window_lit',-.96,4.19,2.16)
        add('dormer',-.57,7.35,1.19)
        add('chimney',1.22,5.88,-.99)
        add('awning',-.96,2.29,2.60)
    return centered(result)


def build(out, make):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for d in ['modules','samples','textures']:
        (out/d).mkdir(parents=True,exist_ok=True)
    paint(out/'textures')
    for name in [*TRIM,'slate','linen','amber_glass','embers']:
        color=(1,1,1)
        emissive=name in ('amber_glass','embers')
        if emissive:
            color=(.68,.32,.09) if name=='amber_glass' else (.8,.15,.025)
        MATERIALS[name]=(color,.55 if name=='ironwork' else .85,.4 if name=='ironwork' else 0,1)
        m=material(name)
        m.name='MAT_'+name
        if emissive:
            shader=m.node_tree.nodes['Principled BSDF']
            shader.inputs['Emission Color'].default_value=(*color,1)
            shader.inputs['Emission Strength'].default_value=1.4
    parts={}
    for name in MODULES:
        root=make(name).build()
        meshes=centered(list(root.children))
        for ob in meshes:
            sheet_uv(ob,ob.data.materials[0].name.removeprefix('MAT_'))
        parts[name]=meshes
        glb(out/'modules'/f'{name}.glb',meshes)
    # Reuse the interior's anvil mesh with the exterior trim. Its anchor is for
    # interior gameplay only, so only the mesh children enter the visual sample.
    from props_forge import anvil_set
    anvil = anvil_set().build()
    meshes = centered([ob for ob in anvil.children if ob.type == 'MESH'])
    for ob in meshes:
        original = ob.data.name.split('__')[-1]
        target = 'oak' if original in ('bark', 'endgrain') else 'ironwork'
        ob.data.materials[0] = material(target)
        sheet_uv(ob, target)
    parts['anvil_set'] = meshes
    for name in ['forge_shop','smiths_lodging']:
        meshes=assembly(parts,name=='forge_shop')
        bpy.ops.object.select_all(action='DESELECT')
        for ob in meshes:
            ob.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
        model = bpy.context.view_layer.objects.active
        model.name = name
        glb(out/'samples'/f'{name}.glb',[model])
