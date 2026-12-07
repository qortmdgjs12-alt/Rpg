"""Builds the review boards from the renders/ folder (Pillow only)."""
import os, sys
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); R = os.path.join(HERE, 'renders')
def font(sz):
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc'):
        if os.path.exists(p):
            return ImageFont.truetype(p, sz)
    return ImageFont.load_default()
def board(names, labels, out, cell=(960, 720)):
    W = cell[0] * len(names); H = cell[1] + 44
    im = Image.new('RGB', (W, H), (11, 25, 32)); d = ImageDraw.Draw(im)
    for i, (n, l) in enumerate(zip(names, labels)):
        a = Image.open(os.path.join(R, n)).convert('RGB').resize(cell, Image.LANCZOS)
        im.paste(a, (i * cell[0], 44)); d.text((i * cell[0] + 14, 10), l, fill=(230, 210, 170), font=font(22))
    im.save(os.path.join(R, out)); print('wrote', out, im.size)
if __name__ == '__main__':
    board(['blender_front.png', 'blender_side.png', 'blender_threequarter.png'], ['front (Cycles)', 'side (Cycles)', '3/4 (Cycles)'], 'board_front_side_threequarter.png')
    # game-scale: 1920x1080 frame crop around the sofa pair, 3x nearest-neighbour so pixels are honest
    g = Image.open(os.path.join(R, 'game_1080_pitch43.png'))
    box = (760, 150, 1420, 420)
    c = g.crop(box).resize(((box[2] - box[0]) * 3, (box[3] - box[1]) * 3), Image.NEAREST); c.save(os.path.join(R, 'game_1080_pitch43_crop_x3.png'))
    # side-by-side of the 1:1 pixel crop for the pitch candidates
    names = ['game_1080_pitch18.png', 'game_1080_pitch22.png', 'game_1080_pitch43.png', 'game_1080_pitch48.png']
    labels = ['pitch 18', 'pitch 22', 'pitch 43', 'pitch 48']
    tiles = []
    for n in names:
        a = Image.open(os.path.join(R, n)).crop((810, 160, 1370, 440)).resize((1120, 560), Image.NEAREST); tiles.append(a)
    W = 1120 * 2; H = 560 * 2 + 0
    im = Image.new('RGB', (W, H + 0), (11, 25, 32)); d = ImageDraw.Draw(im)
    for i, (t, l) in enumerate(zip(tiles, labels)):
        im.paste(t, ((i % 2) * 1120, (i // 2) * 560)); d.text(((i % 2) * 1120 + 12, (i // 2) * 560 + 8), l + ' (FHD, crop x2 nearest)', fill=(240, 220, 180), font=font(22))
    im.save(os.path.join(R, 'game_pitch_compare_x2.png')); print('wrote pitch compare')
