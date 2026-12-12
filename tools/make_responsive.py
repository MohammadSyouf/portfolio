"""Write 640 px-wide copies of the hero's colour layers for srcset.

The full-size layers (public/hero/{photo,plate,person,drone}.webp) are written
by tools/make_layers.py. Phones and a desktop at 1x DPR show the photo panel
well under 960 px wide, so they get these copies instead (see HeroCss.tsx and
the preload in index.html). Rerun after make_layers.py:

    tools/.venv/Scripts/python tools/make_responsive.py
"""
from pathlib import Path

from PIL import Image, ImageFilter

HERO = Path(__file__).resolve().parent.parent / 'public/hero'
WIDTH = 640

for name in ('photo', 'plate', 'person', 'drone'):
    src = HERO / f'{name}.webp'
    im = Image.open(src)
    h = round(im.height * WIDTH / im.width)
    out = HERO / f'{name}-{WIDTH}.webp'
    small = im.resize((WIDTH, h), Image.LANCZOS)
    # Alpha layers keep exact edges; the opaque ones can be lossier.
    small.save(out, 'WEBP', quality=80 if im.mode == 'RGBA' else 74, method=6, exact=im.mode == 'RGBA')
    print(f'{out.name}: {out.stat().st_size // 1024} KB (from {src.stat().st_size // 1024} KB)')

# The drone that leaves the hero and follows the reader (src/components/
# DroneCompanion.tsx): the drone layer cropped to its own box, 480 px wide, and
# that box as fractions of the frame so the copy can start exactly on the
# photo's drone (src/generated/drone-mini.json).
import json

drone = Image.open(HERO / 'drone.webp')
box = drone.getchannel('A').point(lambda a: 255 if a > 24 else 0).getbbox()
crop = drone.crop(box)
icon = crop.resize((480, round(crop.height * 480 / crop.width)), Image.LANCZOS)

# The propellers are redrawn as spinning blades in DroneCompanion.tsx, so the
# photo's own (motion-blurred, static) blades are removed from this copy: red
# pixels inside each blade's band, leaving the hub and the spinner in place.
import numpy as np

a = np.array(icon).astype(int)
r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
red = (r > 100) & (r - g > 40) & (r - b > 30) & (al > 20)
band = np.zeros(red.shape, bool)
# (x0, x1, y0, y1, hub x, half-width of the hub that stays): sprite pixels.
for x0, x1, y0, y1, hub, keep in ((28, 242, 96, 119, 129, 14), (0, 140, 138, 161, 75, 14), (288, 480, 117, 143, 388, 15)):
    band[y0:y1, x0:x1] = True
    band[y0:y1, max(0, hub - keep):hub + keep] = False
mask = Image.fromarray((red & band).astype('uint8') * 255).filter(ImageFilter.MaxFilter(5))
a[..., 3] = np.where(np.array(mask) > 0, 0, al)
# The pale halo of the motion blur is not red: clear whole stretches of each
# band that hold nothing but blade (the hubs, the mast cable and the frame stay).
for x0, x1, y0, y1 in ((28, 115, 96, 119), (143, 189, 96, 119), (205, 242, 96, 119),
                       (0, 62, 138, 161), (290, 373, 117, 141), (403, 480, 117, 143)):
    a[y0:y1, x0:x1, 3] = 0
icon = Image.fromarray(a.astype('uint8'), 'RGBA')
# The blade hid a stretch of the GPS mast: draw it back, a plain dark line.
from PIL import ImageDraw

ImageDraw.Draw(icon).line([(198, 94), (198, 119)], fill=(34, 34, 38, 255), width=3)

# The cut-out keeps a fringe of the original sky: bluish-white pixels along its
# edge, some of them fully opaque. Peel them from the outside in, through pixels
# that look like sky only (the frame is neutral white and stops the peel), then
# soften the edge a little (no erosion: it would eat the thin GPS cable).
a = np.array(icon).astype(int)
r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
sky = ((b - r >= 14) & (r >= 140)) | ((al < 200) & (r + g + b > 450))
gone = al < 40


def touches(m):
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


for _ in range(80):
    grow = sky & touches(gone) & ~gone
    if not grow.any():
        break
    gone |= grow
# Sky seen through gaps in the frame is enclosed, so the peel cannot reach it:
# clear the clearly bluish, bright pixels wherever they are.
gone |= (b - r >= 18) & (r + g + b > 560)
al = np.where(gone, 0, al)
alpha = Image.fromarray(al.astype('uint8')).filter(ImageFilter.GaussianBlur(0.5))
a[..., 3] = np.array(alpha)
icon = Image.fromarray(a.astype('uint8'), 'RGBA')
print('fringe pixels peeled:', int(gone.sum()))
print('blade pixels removed:', int((np.array(mask) > 0).sum()))
icon.save(HERO / 'drone-mini.webp', 'WEBP', quality=84, method=6, exact=True)
W, H = drone.size
(HERO.parent.parent / 'src/generated/drone-mini.json').write_text(
    json.dumps({'bbox': [box[0] / W, box[1] / H, box[2] / W, box[3] / H], 'width': icon.width, 'height': icon.height}, indent=2) + '\n'
)
print(f'drone-mini.webp: {icon.size}, {(HERO / "drone-mini.webp").stat().st_size // 1024} KB')
