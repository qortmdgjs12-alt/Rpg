"""Pixel-painted trim bands. Geometry UVs address these sheets at 32 texels/metre."""
import numpy as np
from PIL import Image

TRIM = ['ash_stone', 'limestone', 'oak', 'plaster', 'ironwork', 'brasswork', 'hide', 'paper']
COLORS = ['59606B', '686F79', '543E31', '8A8072', '42454B', '77634B', '624938', '948975']


def paint(directory):
    directory.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(4729)

    def tint(hexcode, value, cap):
        rgb = np.array(list(bytes.fromhex(hexcode)))
        return np.clip(np.rint(rgb * value[..., None]), 0, cap).astype('uint8')

    y, x = np.indices((256, 2048))
    bands = []
    for i, (name, base) in enumerate(zip(TRIM, COLORS)):
        grain = rng.integers(-2, 3, x.shape) / 80
        if name in ('ash_stone', 'limestone'):
            course = y // 9
            col = (x + 10*(course % 2)) // 21
            variation = .89 + .022*((course*17 + col*13) % 9)
            mortar = (y % 9 == 0) | ((x + 10*(course % 2)) % 21 == 0)
            value = np.where(mortar, .68, variation) + grain
        elif name == 'oak':
            value = .93 + .07*np.sin(x*1.5 + np.sin(y/13)) + grain
            value -= .15 * ((x % 8 == 0) & (y % 39 < 33))
        elif name == 'plaster':
            # Mesh base lands at row 192. Darken the damp lower metre.
            value = .95 - .23*np.clip((y - 151 + 4*np.sin(x/9))/38, 0, 1) + grain
        else:
            value = .94 + grain
        bands.append(tint(base, value, [132,132,117,158,112,128,117,158][i]))
    Image.fromarray(np.concatenate(bands)).save(directory/'building.png', optimize=True)
    y, x = np.indices((2048, 2048))
    row = y // 11
    u = x + 7*(row % 2)
    value = 1 + (((u//15*37 + row*13) % 9)-4)*.022
    value = np.where((y%11 == 0) | (u%15 == 0), .72, value)
    slate = tint('4B575E', value, 117)
    moss = (np.sin(x/18)+np.sin(y/9)+np.cos((x+y)/14)>2.1) & (y%11 < 4)
    slate[moss] = [65,80,70]
    Image.fromarray(slate).save(directory/'slate.png', optimize=True)
    y,x = np.indices((1024,1024))
    colors = np.array([[122,64,56],[140,131,115],[46,59,78],[140,131,115]])
    weave = 1 - .04*((x%2 + y%3) % 3)
    fabric = np.rint(colors[(x//8)%4]*weave[...,None]).astype('uint8')
    Image.fromarray(fabric).save(directory/'linen.png', optimize=True)
