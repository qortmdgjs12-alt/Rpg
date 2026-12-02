"""Render the shared GLBs as an asset vignette and the full forest layout."""
import json
import math
import sys
import tempfile
from pathlib import Path
from random import Random

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_moonshade_kit import OUT
from build_moonshade_terrain import height


def position(xyz):
    x,y,z=xyz
    return Vector((x,-z,y))


def clear():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    bpy.data.orphans_purge(do_recursive=True)
    # Blender keeps old context-owned view settings between the two renders.
    bpy.context.scene.camera=None


def library():
    bpy.ops.import_scene.gltf(filepath=str(OUT/'forest-kit.glb'))
    bpy.context.view_layer.update()
    roots=[o for o in bpy.context.scene.objects if o.parent is None]
    store={}
    for root in roots:
        store[root.name]=[(obj.data,root.matrix_world.inverted()@obj.matrix_world)
                          for obj in root.children_recursive if obj.type=='MESH']
    for root in roots:
        for obj in [*root.children_recursive,root]:
            bpy.data.objects.remove(obj,do_unlink=True)
    assert len(store)==25 and all(store.values())
    return store


def place(kit, asset, xyz, scale=1, yaw=0):
    vector=[scale]*3 if isinstance(scale,(float,int)) else scale
    sx,sy,sz=vector
    transform=Matrix.Translation(position(xyz))@Matrix.Rotation(yaw,4,'Z')@Matrix.Diagonal((sx,sz,sy,1))
    scene=bpy.context.scene
    group=bpy.data.objects.new(asset,None)
    scene.collection.objects.link(group)
    group.matrix_world=transform
    for data,local in kit[asset]:
        obj=bpy.data.objects.new(asset+' part',data)
        scene.collection.objects.link(obj)
        obj.parent=group
        obj.matrix_basis=local
    return group


def mat(name, color, roughness=.82, emission=0):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    shader=m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(*color,1)
    shader.inputs['Roughness'].default_value=roughness
    if emission:
        shader.inputs['Emission Color'].default_value=(*color,1)
        shader.inputs['Emission Strength'].default_value=emission
    return m


def cube(name, xyz, dimensions, material, bevel=0, yaw=0, tile=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=position(xyz))
    obj=bpy.context.object
    obj.name=name
    x,y,z=dimensions
    obj.dimensions=(x,z,y)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    obj.rotation_euler.z=yaw
    obj.data.materials.append(material)
    if tile:
        uv = obj.data.uv_layers.active.data
        for loop in obj.data.loops:
            x, y, _ = obj.data.vertices[loop.vertex_index].co
            uv[loop.index].uv = (x / tile, y / tile)
    if bevel:
        mod=obj.modifiers.new('Worn edge','BEVEL')
        mod.width=bevel
        mod.segments=2
        obj.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
    return obj


def light(name, kind, xyz, energy, color, size, target=None):
    data=bpy.data.lights.new(name,kind)
    data.energy,data.color=energy,color
    if kind=='AREA':
        data.shape='DISK'
        data.size=size
    else:
        data.shadow_soft_size=size
    rig=bpy.data.objects.new(name,data)
    bpy.context.scene.collection.objects.link(rig)
    rig.location=position(xyz)
    if target is not None:
        rig.rotation_euler=(position(target)-rig.location).to_track_quat('-Z','Y').to_euler()


def haze(xyz, scale, density):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,radius=1,location=position(xyz))
    cloud=bpy.context.object
    cloud.name='Foothill water mist'
    cloud.scale=(scale[0],scale[2],scale[1])
    m=bpy.data.materials.new('Water mist')
    m.use_nodes=True
    nodes,l=m.node_tree.nodes,m.node_tree.links
    nodes.clear()
    out=nodes.new('ShaderNodeOutputMaterial')
    v=nodes.new('ShaderNodeVolumePrincipled')
    v.inputs['Color'].default_value=(.65,.83,.93,1)
    v.inputs['Density'].default_value=density
    v.inputs['Anisotropy'].default_value=.42
    l.new(v.outputs['Volume'],out.inputs['Volume'])
    cloud.data.materials.append(m)


def fireflies(areas, seed):
    rand=Random(seed)
    glow=mat('Firefly light',(.87,.65,.18),.35,3.7)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=1)
    original=bpy.context.object
    geometry=original.data
    geometry.materials.append(glow)
    bpy.data.objects.remove(original,do_unlink=True)
    for x,y,z,spread,count in areas:
        for i in range(count):
            spark=bpy.data.objects.new('Firefly',geometry)
            bpy.context.scene.collection.objects.link(spark)
            spark.location=position((x+rand.uniform(-spread,spread),y+rand.uniform(.2,1.2),z+rand.uniform(-spread*.61,spread*.61)))
            s=rand.uniform(.022,.062)
            spark.scale=(s,s,s)


def backdrop(y):
    cube('Display background',(0,y,0),(210,.19,210),mat('Slate blue display',(.027,.045,.069),.95))


def overview():
    clear()
    kit=library()
    bpy.ops.import_scene.gltf(filepath=str(OUT/'forest-terrain.glb'))
    layout=json.loads((OUT/'layout.json').read_text())
    for entry in layout['placements']:
        place(kit,entry['asset'],entry['position'],entry['scale'],entry['yaw'])
    assert len(layout['placements']) > 300
    backdrop(-1.28)
    # Dark recesses behind the two perforated entrance meshes remain stage props.
    dark=mat('Recess shade',(.019,.029,.032))
    cube('Temple interior shadow',[10.0,8.02,-28.1],(4.0,4.4,.36),dark,.23)
    cube('Cave inner backing',[18.9,height(19,14.6)+1.17,14.22],(3.08,2.94,.32),dark,.24)
    haze((14.67,1.54,-12.46),(2.34,.72,1.49),.095)
    haze((14.8,2.02,-13.59),(1.45,.67,.91),.088)
    haze((3.65,.51,3.32),(1.03,.29,1.19),.135)
    fireflies([(-13,2.04,13.8,2.8,14),(-10,2.74,-4,4,16),(15.7,2.7,16.6,3,14),(9,7.9,-24,4,17)],108)
    for x,z,energy in [(-14.18,16.24,126),(-9.05,10.56,126),(8.36,10,102),(7.4,-23.06,230),
                       (18.96,16.22,105),(-11.1,-19.85,105)]:
        light('Warm lantern pool','POINT',(x,height(x,z)+1.47,z),energy,(1,.59,.26),.49)
    light('Cave crystals','POINT',(18.25,height(18.25,16.6)+.66,16.6),94,(.22,.72,.76),.46)
    light('Falls moon wash','POINT',(14.83,4.1,-10.39),390,(.39,.74,1),1.6)
    look(camera=(13.6,68.0,92.0), target=(0,6.2,-1.8), ortho=92.6,
         lamps=[((-29,39,32),18800,(.83,.90,1),37),((3.0,41,-35),24300,(.56,.74,1),30),
                ((25,20,15),4300,(1,.80,.61),22)], exposure=.49, mist=(44,113), resolution=(1810,1250))
    return 'forest-layout'


def vignette():
    clear()
    kit=library()
    stage=mat('Vignette cutaway',(.067,.113,.096))
    loam=bpy.data.materials['MS_moss']
    dry=mat('Vignette woodland trail',(.228,.174,.106))
    # A smaller creek vignette reveals the branch silhouettes and materials at close range.
    cube('Woodland display plinth',(0,-.52,0),(25.5,.93,17.2),stage,.28)
    cube('North meadow bank',(.1,.02,-3.76),(25.0,.27,8.81),loam,.44,tile=3.4)
    cube('South meadow bank',(-.16,.01,5.33),(24.9,.25,6.02),loam,.40,tile=3.4)
    cube('Woodland trail',(.15,.18,4.46),(9.5,.051,1.44),dry,.13,yaw=-.18)
    cube('Woodland trail approach',(.66,.185,3.29),(2.3,.058,2.42),dry,.18)
    cube('Grove shelf',(-5.46,.56,-4.71),(9.2,1.11,5.97),loam,.58,yaw=.06,tile=3.4)
    cube('Creek pool',(.08,-.13,1.5),(24.42,.21,3.57),mat('Showcase clear water',(.064,.25,.24),.28),.22)
    for x,z,s in [(-10,1.41,1.1),(-8.5,2.38,.83),(-7.1,2.9,.64),(-5.12,1.93,.80),(-3.65,.85,1.04),
                  (3.21,2.68,.99),(4.4,.67,.70),(6.01,2.75,1.24),(9.47,.10,1.07),(11.0,1.8,1.20)]:
        place(kit,'mossy_boulders',(x,.015,z),s,x*.1)
    notable=[
        ('ancient_heartwood',(-5.1,.99,-4.23),.75,.13),('oak_canopy',(-9.42,.16,-5.45),.64,.87),
        ('moon_cedar',(1.55,.16,-6.32),.78,.51),('silver_birch',(5.7,.15,-5.79),.76,-.91),
        ('ridge_pine',(9.52,.15,-4.77),.73,.69),('stream_willow',(8.7,.14,1.02),.64,.37),
        ('footbridge',(.51,.18,1.37),(.90,.95,.70),-.06),
        ('cliff_strata',(-5.69,.01,-1.72),(1.33,.37,1.1),.09),
        ('stone_steps',(-2.69,.03,-1.56),(.57,.54,.84),.30),
        ('ruined_column',(-1.99,.16,-.39),.78,.32),('ruined_column',(-.80,.16,-2.80),.95,.62),
        ('lunar_altar',(2.19,.15,-2.50),.79,-.11),
        ('vine_cave_entry',(7.14,.17,-3.08),.89,-.18),
        ('old_waypost',(-2.90,.14,4.43),1.06,-.24),
        ('timber_fence',(-5.49,.14,5.04),.84,-.18),('fallen_log',(-8.44,.15,3.89),.78,.33),
        ('exposed_roots',(-6.35,.94,-1.47),.89,.36),('lumen_mushrooms',(4.47,.18,-1.44),1.19,-.38),
        ('crystal_cluster',(5.57,.17,-.97),1.00,.24),('ironbound_chest',(7.16,.17,-2.65),.96,-.18),
    ]
    for asset,co,s,yaw in notable:
        place(kit,asset,co,s,yaw)
    cube('Cave backdrop',(7.15,1.35,-4.13),(2.32,2.42,.40),mat('Cave vignette dark',(.021,.032,.035)),.28)
    rand=Random(514)
    for i in range(98):
        x=rand.uniform(-11.35,11.3)
        z=rand.choice((rand.uniform(3.25,6.68),rand.uniform(-4.4,.18)))
        if (abs(x)<2.1 and z>0) or (abs(x-7.05)<2 and -.5>z>-4):
            continue
        floor=.99 if -9.6<x<-1.5 and -6.97<z<-2.05 else .15
        name=rand.choices(('fern_cluster','meadow_grass','wildflowers','bramble_shrub'),(.36,.29,.19,.16))[0]
        place(kit,name,(x,floor,z),rand.uniform(.55,.96),rand.uniform(-math.pi,math.pi))
    for asset,x,z in [('fern_cluster',-1.29,3.45),('wildflowers',-3.74,3.60),('wildflowers',2.23,4.32),
                      ('fern_cluster',5.64,3.89),('meadow_grass',.98,-.28),('bramble_shrub',-3.02,2.54)]:
        place(kit,asset,(x,.15,z),1.12)
    fireflies([(-4.0,1.06,2.0,3,10),(6.1,.69,-1.67,2.5,14)],56)
    haze((8.63,.21,1.0),(1.69,.29,.67),.057)
    light('Waypost lantern','POINT',(-2.58,1.65,4.45),96,(1,.53,.21),.34)
    light('Cave lantern bounced','POINT',(7.17,1.24,-2.86),63,(1,.51,.20),.42)
    light('Crystal lantern','POINT',(5.11,1.09,-.65),58,(.25,.70,.78),.38)
    backdrop(-1.16)
    look(camera=(9.55,14.5,28.3),target=(.22,4.18,.02),ortho=33.4,
         lamps=[((-11,16,11),2450,(.94,.87,.71),12),((3,15,-13),4430,(.48,.70,1),12),
                ((11,8,10),1050,(.55,.81,.88),14)],exposure=.54,mist=(20,52),resolution=(1740,1200))
    return 'asset-vignette'


def look(camera,target,ortho,lamps,exposure,mist,resolution):
    scene=bpy.context.scene
    for i,(where,energy,tint,size) in enumerate(lamps):
        light(('Soft silver key','Blue moon rim','Fill')[i],'AREA',where,energy,tint,size,target)
    data=bpy.data.cameras.new('Orthographic camera')
    data.type='ORTHO'
    data.ortho_scale=ortho
    obj=bpy.data.objects.new('Orthographic camera',data)
    scene.collection.objects.link(obj)
    obj.location=position(camera)
    obj.rotation_euler=(position(target)-obj.location).to_track_quat('-Z','Y').to_euler()
    scene.camera=obj
    world=bpy.data.worlds.new('Moonlit atmosphere')
    world.use_nodes=True
    world.node_tree.nodes['Background'].inputs['Color'].default_value=(.49,.65,.81,1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value=.34
    scene.world=world
    world.mist_settings.start=mist[0]
    world.mist_settings.depth=mist[1]
    world.mist_settings.falloff='QUADRATIC'
    scene.view_layers[0].use_pass_mist=True
    scene.render.engine='CYCLES'
    scene.cycles.samples=28
    scene.cycles.use_denoising=False
    scene.render.resolution_x,scene.render.resolution_y=resolution
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    scene.view_settings.exposure=exposure
    scene.use_nodes=True
    tree=scene.node_tree
    tree.nodes.clear()
    layer=tree.nodes.new('CompositorNodeRLayers')
    multiply=tree.nodes.new('CompositorNodeMath')
    multiply.operation='MULTIPLY'
    multiply.inputs[1].default_value=.26
    tree.links.new(layer.outputs['Mist'],multiply.inputs[0])
    blend=tree.nodes.new('CompositorNodeMixRGB')
    blend.inputs[2].default_value=(.125,.201,.282,1)
    tree.links.new(multiply.outputs[0],blend.inputs[0])
    tree.links.new(layer.outputs['Image'],blend.inputs[1])
    glow=tree.nodes.new('CompositorNodeGlare')
    glow.glare_type='FOG_GLOW'
    glow.quality='HIGH'
    glow.threshold=1.37
    glow.mix=-.72
    tree.links.new(blend.outputs[0],glow.inputs[0])
    result=tree.nodes.new('CompositorNodeComposite')
    tree.links.new(glow.outputs[0],result.inputs[0])


def run_view(builder, directory, render=True):
    name=builder()
    scene=bpy.context.scene
    scene.render.filepath=str(directory/(name+'.png'))
    if render:
        bpy.ops.render.render(write_still=True)
    return {'scene':name,'objects':len(scene.objects),'meshDatablocks':len(bpy.data.meshes)}


def main():
    directory=Path(sys.argv[sys.argv.index('--')+1]) if '--' in sys.argv else Path(tempfile.gettempdir())/'moonshade-previews'
    directory.mkdir(parents=True,exist_ok=True)
    for builder in (overview,vignette):
        print(run_view(builder,directory),flush=True)


if __name__ == '__main__':
    main()
