"""Remove the leftover sky from the edge of the drone cut-out.

The drone layer was cut out of a pale sky, so its edge keeps a fringe of that
sky: bluish-white pixels, some of them fully opaque, plus the white glow around
the thin GPS cable and the blade tips. On the dark or brown parts of the page
they show as white halos. This peels them from the outside in, through pixels
that look like sky only (the frame is neutral white and stops the peel), clears
bright bluish pixels that sit inside gaps of the frame, and softens the edge
by half a pixel (no erosion: it would eat the thin cable).

    tools/.venv/Scripts/python tools/defringe.py public/hero/drone.webp

make_layers.py calls defringe() itself, so this command is only for a layer
made before that step existed. Running it twice only softens the edge more.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter


def _touches(m):
    t = np.zeros_like(m)
    t[1:, :] |= m[:-1, :]
    t[:-1, :] |= m[1:, :]
    t[:, 1:] |= m[:, :-1]
    t[:, :-1] |= m[:, 1:]
    t[1:, 1:] |= m[:-1, :-1]
    t[:-1, :-1] |= m[1:, 1:]
    t[1:, :-1] |= m[:-1, 1:]
    t[:-1, 1:] |= m[1:, :-1]
    return t


def defringe(im, blur=0.5):
    """Return an RGBA copy of `im` without the sky fringe on its edge."""
    im = im.convert('RGBA')
    box = im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()
    if box is None:
        return im
    pad = 8
    box = (max(0, box[0] - pad), max(0, box[1] - pad), min(im.width, box[2] + pad), min(im.height, box[3] + pad))
    a = np.array(im.crop(box)).astype(int)
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    sky = ((b - r >= 14) & (r >= 140)) | ((al < 200) & (r + g + b > 450))
    gone = al < 40
    for _ in range(200):
        grow = sky & _touches(gone) & ~gone
        if not grow.any():
            break
        gone |= grow
    gone |= (b - r >= 18) & (r + g + b > 560)
    al = np.where(gone, 0, al)
    alpha = Image.fromarray(al.astype('uint8')).filter(ImageFilter.GaussianBlur(blur))
    a[..., 3] = np.array(alpha)
    out = im.copy()
    out.paste(Image.fromarray(a.astype('uint8'), 'RGBA'), box[:2])
    return out


if __name__ == '__main__':
    path = Path(sys.argv[1])
    defringe(Image.open(path)).save(path, 'WEBP', quality=88, method=6, exact=True)
    print(f'defringed {path}')
