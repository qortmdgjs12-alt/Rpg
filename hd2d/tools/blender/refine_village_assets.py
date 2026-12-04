"""Refine the approved plaza models with bpy. Run stages A–E against a BASE checkout."""
import argparse
import math
import tempfile
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix
from PIL import Image

from build_moonlit_village import PALETTE, props
from kit import MATERIALS, Prop, material

MODELS = Path('assets/hd2d/moonlit-village/models')
GUILD = Path('assets/hd2d/models/guild_hall.glb')
STAGES = {
    'A': ('guild_hall',),
    'B': ('smithy_exterior',),
    'C': ('streetlamp',),
    'D': ('general_store', 'timber_house', 'moon_inn'),
    'E': ('barrel', 'crate', 'hanging_sign', 'flowerbed', 'timber_fence', 'timber_steps', 'stone_arch'),
}
COLORS = {
    'oak': ('5E483B', .86, 'wood'),
    'ash_stone': ('697177', .90, 'masonry'),
    'limestone': ('85847C', .86, 'masonry'),
    'parchment_plaster': ('9B9182', .90, 'plaster'),
    'sage_plaster': ('939287', .87, 'plaster'),
    'rose_plaster': ('A29488', .88, 'plaster'),
    'indigo_slate': ('4D5866', .71, 'tile'),
    'teal_slate': ('495E62', .73, 'tile'),
    'wine_slate': ('555968', .76, 'tile'),
    'soot_slate': ('454E5B', .72, 'tile'),
    'ironwork': ('44464D', .55, 'iron'),
    'brasswork': ('AB8955', .49, 'iron'),
    'amber_glass': ('F2BB75', .58, 'glass'),
    'embers': ('E79350', .82, 'glass'),
    'lavender': ('817586', .93, None),
    'primrose': ('AC9472', .92, None),
    'leaf': ('37503B', .92, 'foliage'),
    'loam': ('4A4136', 1, 'masonry'),
}


def rgb(hex_color):
    return np.array([int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def linear(color):
    return np.where(color <= .04045, color / 12.92, ((color + .055) / 1.055) ** 2.4)


def texture(path, values, non_color=False):
    Image.fromarray(np.uint8(np.clip(values, 0, 1) * 255 + .5)).save(path, lossless=True)
    image = bpy.data.images.load(str(path), check_existing=False)
    if non_color:
        image.colorspace_settings.name = 'Non-Color'
    return image


def weather(seed, pattern, size):
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[:size, :size] / size
    tau = math.tau
    mottling = (np.sin(tau*(3*x + y)) + np.cos(tau*(2*y - 4*x)) +
                np.sin(tau*(11*x + 7*y))*.32) / 2.32
    grain = rng.normal(0, .018, x.shape)
    moss = np.zeros_like(x)
    if pattern in ('tile', 'masonry'):
        rows, cols = (7, 9) if pattern == 'tile' else (6, 5)
        row = np.floor(y * rows).astype(int)
        shift = .5 * (row % 2)
        col = np.floor(cols*x + shift).astype(int) % cols
        u, v = (cols*x + shift) % 1, rows*y % 1
        seam = np.minimum.reduce((u, 1 - u, v, 1 - v))
        face = np.clip((seam - .018) / .065, 0, 1)
        offsets = rng.choice((-.12, -.045, .035, .10), (rows, cols))
        grain += offsets[row, col] * face + (face - 1) * .30
        relief = face * .48 + mottling * .055
        moss = np.clip((mottling + .34 * np.cos(tau * (5*x - 3*y)) - .56) * .7, 0, .32)
    elif pattern == 'wood':
        relief = np.sin(tau * (16*x + .31 * np.sin(tau*y))) * .08
        grain += relief + .038 * np.sin(tau * (47*x + .22 * np.cos(tau * 2*y)))
    elif pattern == 'plaster':
        relief = mottling * .18 + grain
        moss = np.clip((mottling - .36) * .31, 0, .25)
    elif pattern == 'glass':
        relief = np.zeros_like(x)
        grain += .09*np.cos(tau*(y - .5)) + .04*np.sin(tau*3*x)*np.sin(tau*4*y)
    else:
        relief = grain * .55 + mottling * .07
        grain += .04*np.sin(tau*(13*y + x))
    return grain + mottling*.075, relief, moss


def prepare(used, directory):
    for seed, (name, (original, rough, repeat, pattern)) in enumerate(PALETTE.items()):
        if name not in used:
            continue
        hex_color, rough, pattern = COLORS.get(name, (original, rough, pattern))
        color = rgb(hex_color)
        metallic = .50 if name in ('ironwork', 'brasswork') else 0
        MATERIALS[name] = (tuple(linear(color)), rough, metallic, repeat)
        mat = material(name)
        mat.name = 'MAT_' + name
        nodes = mat.node_tree.nodes
        links = mat.node_tree.links
        bsdf = nodes['Principled BSDF']
        if pattern:
            brightness, relief, moss = weather(seed, pattern, 128 if pattern in ('iron', 'glass') else 256)
            albedo = color * np.clip(1 + brightness[..., None], .62, 1.35)
            albedo = albedo * (1 - moss[..., None]) + rgb('2E4735') * moss[..., None]
            diffuse = nodes.new('ShaderNodeTexImage')
            diffuse.image = texture(directory / f'{name}-albedo.webp', albedo)
            links.new(diffuse.outputs['Color'], bsdf.inputs['Base Color'])
            # MAT_oak is shared by the kit loader. Its deduplication key includes
            # the GLB-local normal texture index, so keep the oak grain in albedo.
            if pattern != 'glass' and name != 'oak':
                # Wrapping differences keep the baked normal seamless.
                dx = np.roll(relief, 1, axis=1) - np.roll(relief, -1, axis=1)
                dy = np.roll(relief, -1, axis=0) - np.roll(relief, 1, axis=0)
                normal = np.stack((dx, dy, np.ones_like(dx)), axis=-1)
                normal = normal / np.linalg.norm(normal, axis=-1, keepdims=True)
                normal_tex = nodes.new('ShaderNodeTexImage')
                normal_tex.image = texture(directory / f'{name}-normal.webp', normal * .5 + .5, True)
                normal_map = nodes.new('ShaderNodeNormalMap')
                normal_map.inputs['Strength'].default_value = .56
                links.new(normal_tex.outputs['Color'], normal_map.inputs['Color'])
                links.new(normal_map.outputs['Normal'], bsdf.inputs['Normal'])
        if name in ('amber_glass', 'embers'):
            links.new(diffuse.outputs['Color'], bsdf.inputs['Emission Color'])
            bsdf.inputs['Emission Strength'].default_value = 1.4 if name == 'amber_glass' else 2.5


def export(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', export_image_format='AUTO',
                              export_cameras=False, export_lights=False, export_animations=False,
                              export_extras=False, export_yup=True)


def guild(source, output, directory):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source / GUILD))
    atlas = bpy.data.materials['moonlit_atlas_v2']
    image_node = next(n for n in atlas.node_tree.nodes if n.type == 'TEX_IMAGE')
    image = Image.open(source / GUILD.parent / Path(image_node.image.filepath).name).convert('RGB')
    pixels = np.array(image, dtype=np.float32) / 255
    tile = image.width // 4
    for col, hex_color, pattern in [(0,'757780','masonry'), (1,'4D5866','tile'),
                                    (2,'5E483B','wood'), (3,'7B8277','masonry')]:
        patch = pixels[:tile, col*tile:(col+1)*tile]
        shade = np.mean(patch, axis=-1)
        details, _, moss = weather(col, pattern, tile)
        tone = np.clip(shade / max(.01, np.quantile(shade, .64)), .49, 1.25)
        base = rgb(hex_color) * tone[..., None] * (1 + details[..., None] * .55)
        patch[:] = base * (1 - moss[..., None]) + rgb('2E4735') * moss[..., None]
    image_node.image = texture(directory / 'guild-atlas.webp', pixels)
    panes = bpy.data.materials['window_emissive'].node_tree.nodes['Principled BSDF']
    panes.inputs['Base Color'].default_value = (*linear(rgb('EBB777')), 1)
    panes.inputs['Emission Color'].default_value = (*linear(rgb('FFD28D')), 1)

    # Applied front masonry, within the original envelope and above the collision footprint.
    trim = Prop('guild_ashlar')
    for x in (-3.48, 3.34):
        for row in range(4):
            trim.box((.29 + .07*(row % 2), .19, .10), (x, .68 + row*.22, 2.20),
                     mat='limestone', bevel=.014, jitter=.004)
    # Front faces of the four main casements and two narrower tower lights.
    for x, y, z, w, h in [
        (-.90, 1.295, 2.39, .66, .95), (-.90, 3.055, 2.39, .66, .95),
        (2.65, 1.295, 2.39, .66, .95), (2.65, 3.055, 2.39, .66, .95),
        (-2.83, 2.905, 1.18, .40, .77), (-2.83, 4.625, 1.18, .40, .77),
    ]:
        for side in (-1, 1):
            trim.box((.065, h + .11, .09), (x + side*w/2, y, z), mat='oak')
            trim.box((w, .065, .09), (x, y + side*h/2, z), mat='oak')
        trim.box((.037, h, .045), (x, y, z + .021), mat='oak', bevel=.004)
        trim.box((w, .047, .05), (x, y + h*.16, z + .024), mat='oak', bevel=.004)
        trim.box((w + .17, .075, .14), (x, y - h/2 - .055, z), mat='limestone')
    prepare(trim.bms, directory)
    # The standalone guild uses a different runtime material cache from the village kit.
    material('oak').name = 'MAT_guild_oak'
    trim.build().parent = bpy.data.objects['world']
    assert bpy.data.objects['flag'].parent.name == 'world'
    export(output / GUILD)


def detail(prop):
    if prop.name == 'streetlamp':
        for y, r in [(2.56, .322), (2.98, .391)]:
            prop.lathe([(r-.032,y-.027),(r,y-.027),(r,y+.027),(r-.032,y+.027)],
                       mat='ironwork', segs=6, smooth=False)
        prop.lathe([(.064,1.72),(.092,1.74),(.092,1.79),(.063,1.81)],
                   mat='ironwork',segs=10)
    elif prop.name == 'general_store':
        # Hang the linen hem from the existing canopy. Merchandise stays on the counter.
        center, front = 5.2 * .17, 3.55 / 2
        MATERIALS['market_linen'] = (tuple(linear(rgb('617672'))), .96, 0, 1)
        material('market_linen').name = 'MAT_market_linen'
        for i in range(7):
            x = center + (i - 3) * .405
            prop.prism([(-.20, 0), (-.20, -.15), (-.13, -.22), (0, -.25),
                        (.13, -.22), (.20, -.15), (.20, 0)], .035,
                       (x, 2.49, front + 1.25), mat='market_linen')
        for i in range(3):
            x = center + (i - 1)*.38
            top = 1.13 + i*.02 + (.22 + i*.035)/2
            prop.lathe([(.105, 0), (.105, .03), (.057, .075), (.054, .12),
                        (.066, .13), (.066, .15)], (x, top, front + .32),
                       mat='limestone', segs=8)
            prop.cyl(.054, .045, (x, top + .16, front + .32), mat='oak', segs=8)
    elif prop.name == 'smithy_exterior':
        cx = 4.95*.17
        prop.rivets([(cx+x, y, 3.0) for x in (-.38,.38) for y in (.34,.66)],
                    r=.03, mat='ironwork', normal=(0,0,1))
        for i in range(3):
            prop.box((.035,.075,.019), (cx+(i-1)*.22,.41,2.352),
                     mat='ironwork',bevel=0)


def kit(output, names, directory):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    targets = [prop for prop in props() if prop.name in names]
    for prop in targets:
        detail(prop)
    prepare({m for prop in targets for m in prop.bms}, directory)
    for prop in targets:
        root = prop.build()
        meshes = list(root.children)
        bottom = min(v.co.z for mesh in meshes for v in mesh.data.vertices)
        ground = Matrix.Translation((0, 0, -bottom))
        for mesh in meshes:
            mesh.data.transform(ground)
        export(output / MODELS / (prop.name + '.glb'))
        for obj in [*meshes, root]:
            bpy.data.objects.remove(obj, do_unlink=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='Checkout of the approved BASE (contains the original guild atlas)')
    parser.add_argument('output', type=Path, help='Output root, inside an asset-only worktree or staging directory')
    parser.add_argument('stage', choices=tuple(STAGES))
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='village-polish-') as work:
        if args.stage == 'A':
            guild(args.source.resolve(), args.output.resolve(), Path(work))
        else:
            kit(args.output.resolve(), STAGES[args.stage], Path(work))


if __name__ == '__main__':
    main()
