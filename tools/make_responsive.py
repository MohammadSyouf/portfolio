"""Write 640 px-wide copies of the hero's colour layers for srcset.

The full-size layers (public/hero/{photo,plate,person,drone}.webp) are written
by tools/make_layers.py. Phones and a desktop at 1x DPR show the photo panel
well under 960 px wide, so they get these copies instead (see HeroCss.tsx and
the preload in index.html). Rerun after make_layers.py:

    tools/.venv/Scripts/python tools/make_responsive.py
"""
from pathlib import Path

from PIL import Image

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
icon.save(HERO / 'drone-mini.webp', 'WEBP', quality=84, method=6, exact=True)
W, H = drone.size
(HERO.parent.parent / 'src/generated/drone-mini.json').write_text(
    json.dumps({'bbox': [box[0] / W, box[1] / H, box[2] / W, box[3] / H], 'width': icon.width, 'height': icon.height}, indent=2) + '\n'
)
print(f'drone-mini.webp: {icon.size}, {(HERO / "drone-mini.webp").stat().st_size // 1024} KB')
