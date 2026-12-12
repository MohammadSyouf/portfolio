"""Split the hero photograph into the layers the site renders.

Run from the repo root (see tools/README.md for setup):

    tools/.venv/Scripts/python tools/make_layers.py path/to/photo.jpg

Steps
  1. Depth: Depth Anything V2 Small (Apache-2.0) gives relative inverse depth
     (bright = near). Only the Small checkpoint is Apache-2.0; Base and Large are
     CC-BY-NC-4.0, so they are not used.
  2. Masks: SAM 2.1 (Apache-2.0) segments person, drone, sky, road and trees
     from box and point prompts. The prompts are fractions of the frame, so the
     same script works on any resolution of this photo.
  3. Inpainting: big-LaMa (Apache-2.0) fills the background behind the person
     and the drone, so parallax never exposes a hole. It also builds a sky-only
     plate (everything below the sky filled with sky) for the cloud drift.
  4. Export: WebP colour layers, PNG masks, depth.png (plate) and
     depth_full.png (with the subjects), src/generated/hero-layers.json (the
     anchors and depths the shader needs) and the Open Graph image.

Nothing here reconstructs 3D: each output is a flat image layer of the photo.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "tools" / ".cache"
os.environ.setdefault("HF_HOME", str(CACHE / "hf"))

import torch  # noqa: E402  (HF_HOME must be set before transformers loads)
from transformers import (  # noqa: E402
    AutoImageProcessor,
    AutoModelForDepthEstimation,
    Sam2Model,
    Sam2Processor,
)

DEPTH_MODEL = "depth-anything/Depth-Anything-V2-Small-hf"
SAM_MODEL = "facebook/sam2.1-hiera-large"
LAMA_URL = "https://github.com/enesmsahin/simple-lama-inpainting/releases/download/v0.1.0/big-lama.pt"

# Prompts as fractions of (width, height). They describe this photo: the person
# stands on the right, the drone hovers on the left, the sky fills the top.
PROMPTS: dict[str, dict] = {
    # A box alone selects only the hoodie, so the person is the union of one
    # point prompt per part (face, hood, hand, legs, shoes), clipped to the box.
    "person": {
        "box": (0.565, 0.325, 0.935, 1.0),
        "parts": [(0.729, 0.367), (0.72, 0.345), (0.70, 0.55), (0.615, 0.655),
                  (0.66, 0.80), (0.78, 0.80), (0.625, 0.95), (0.835, 0.95)],
    },
    "drone": {"box": (0.145, 0.270, 0.485, 0.440)},
    "sky": {"points": [(0.10, 0.04), (0.50, 0.05), (0.90, 0.06), (0.30, 0.22), (0.80, 0.20)]},
    "road": {"points": [(0.30, 0.80), (0.20, 0.60), (0.45, 0.95), (0.55, 0.70)]},
    "trees": {"points": [(0.72, 0.30), (0.88, 0.33), (0.60, 0.38), (0.10, 0.42)]},
}


def log(msg: str) -> None:
    print(f"[make_layers] {msg}", flush=True)


def load_photo(path: Path, max_side: int) -> Image.Image:
    img = Image.open(path)
    img = img.convert("RGB")
    # Respect the camera's EXIF rotation.
    from PIL import ImageOps

    img = ImageOps.exif_transpose(img)
    scale = max_side / max(img.size)
    if scale < 1:
        img = img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)
    return img


def estimate_depth(img: Image.Image, device: str) -> np.ndarray:
    log(f"depth: {DEPTH_MODEL}")
    proc = AutoImageProcessor.from_pretrained(DEPTH_MODEL)
    model = AutoModelForDepthEstimation.from_pretrained(DEPTH_MODEL).to(device).eval()
    inputs = proc(images=img, return_tensors="pt").to(device)
    with torch.no_grad():
        out = model(**inputs)
    post = proc.post_process_depth_estimation(out, target_sizes=[(img.height, img.width)])
    d = post[0]["predicted_depth"].float().cpu().numpy()
    d = (d - d.min()) / max(1e-6, d.max() - d.min())
    return d  # 0 = far, 1 = near


def segment(img: Image.Image, device: str) -> dict[str, np.ndarray]:
    log(f"masks: {SAM_MODEL}")
    proc = Sam2Processor.from_pretrained(SAM_MODEL)
    model = Sam2Model.from_pretrained(SAM_MODEL).to(device).eval()
    W, H = img.size
    def run(**kwargs) -> np.ndarray:
        inputs = proc(images=img, return_tensors="pt", **kwargs).to(device)
        with torch.no_grad():
            out = model(**inputs, multimask_output=False)
        m = proc.post_process_masks(out.pred_masks.cpu(), inputs["original_sizes"])[0]
        return m.reshape(-1, H, W)[0].numpy().astype(bool)

    def box_px(b):
        x0, y0, x1, y1 = b
        return [x0 * W, y0 * H, x1 * W, y1 * H]

    masks: dict[str, np.ndarray] = {}
    for name, p in PROMPTS.items():
        if "parts" in p:
            m = run(input_boxes=[[box_px(p["box"])]])
            for x, y in p["parts"]:
                m |= run(input_points=[[[[x * W, y * H]]]], input_labels=[[[1]]])
            x0, y0, x1, y1 = (round(v) for v in box_px(p["box"]))
            clip = np.zeros_like(m)
            clip[y0:y1, x0:x1] = True
            m &= clip
        elif "box" in p:
            m = run(input_boxes=[[box_px(p["box"])]])
        else:
            pts = [[x * W, y * H] for x, y in p["points"]]
            m = run(input_points=[[pts]], input_labels=[[[1] * len(pts)]])
        masks[name] = m
        log(f"  {name}: {m.mean() * 100:.1f}% of frame")
    return masks


def load_lama(device: str) -> torch.jit.ScriptModule:
    path = CACHE / "big-lama.pt"
    if not path.exists():
        log(f"downloading big-LaMa to {path}")
        path.parent.mkdir(parents=True, exist_ok=True)
        torch.hub.download_url_to_file(LAMA_URL, str(path))
    model = torch.jit.load(str(path), map_location=device)
    model.eval()
    return model


def inpaint(lama, rgb: np.ndarray, mask: np.ndarray, device: str) -> np.ndarray:
    """Fill mask (bool HxW) in rgb (uint8 HxWx3) with LaMa; returns uint8."""
    H, W = mask.shape
    ph, pw = (8 - H % 8) % 8, (8 - W % 8) % 8
    img = np.pad(rgb, ((0, ph), (0, pw), (0, 0)), mode="symmetric").astype(np.float32) / 255
    m = np.pad(mask, ((0, ph), (0, pw)), mode="symmetric").astype(np.float32)
    t_img = torch.from_numpy(img).permute(2, 0, 1)[None].to(device)
    t_m = torch.from_numpy(m)[None, None].to(device)
    with torch.no_grad():
        out = lama(t_img, t_m)
    res = out[0].permute(1, 2, 0).cpu().numpy()[:H, :W]
    res = np.clip(res * 255, 0, 255).astype(np.uint8)
    # Keep original pixels outside the mask exactly.
    keep = ~mask
    res[keep] = rgb[keep]
    return res


def mirror_sky(rgb: np.ndarray, sky: np.ndarray) -> np.ndarray:
    H, W = sky.shape
    rows = np.arange(H)[:, None]
    low = np.where(sky, rows, -1).max(axis=0)  # lowest sky pixel per column
    low = np.where(low < 0, int(np.median(low[low >= 0])), low)
    # Reflect each column about its skyline; rows far below repeat the reflection.
    src = np.where(rows <= low[None], rows, 2 * low[None] - rows)
    src = np.clip(src, 0, H - 1)
    cols = np.broadcast_to(np.arange(W)[None], (H, W))
    return rgb[src, cols]


def fill_holes(mask: np.ndarray) -> np.ndarray:
    """Fill regions of ~mask that do not touch the bottom edge of the frame."""
    inv = (~mask).astype(np.uint8)
    H, W = mask.shape
    reach = np.zeros((H + 2, W + 2), np.uint8)
    flood = inv.copy()
    for x in range(W):
        if flood[H - 1, x] == 1:
            cv2.floodFill(flood, reach, (x, H - 1), 2)
    return mask | (flood == 1)


def fill_rows(values: np.ndarray, hole: np.ndarray) -> np.ndarray:
    out = values.copy()
    xs = np.arange(values.shape[1])
    for y in range(values.shape[0]):
        h = hole[y]
        if h.any() and (~h).any():
            out[y, h] = np.interp(xs[h], xs[~h], values[y, ~h])
    return out


def dilate(mask: np.ndarray, px: int) -> np.ndarray:
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * px + 1, 2 * px + 1))
    return cv2.dilate(mask.astype(np.uint8), k) > 0


def clean(mask: np.ndarray, keep_largest: bool = True) -> np.ndarray:
    m = mask.astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    if keep_largest:
        n, lab, stats, _ = cv2.connectedComponentsWithStats(m)
        if n > 1:
            big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
            m = (lab == big).astype(np.uint8)
    return m > 0


def feather(mask: np.ndarray, px: float) -> np.ndarray:
    a = mask.astype(np.float32)
    if px > 0:
        a = cv2.GaussianBlur(a, (0, 0), px)
    return np.clip(a, 0, 1)


def bbox(mask: np.ndarray) -> list[float]:
    ys, xs = np.nonzero(mask)
    H, W = mask.shape
    return [xs.min() / W, ys.min() / H, (xs.max() + 1) / W, (ys.max() + 1) / H]


def save_webp(arr: np.ndarray, path: Path, quality: int = 82) -> None:
    mode = "RGBA" if arr.shape[-1] == 4 else "RGB"
    Image.fromarray(arr, mode).save(path, "WEBP", quality=quality, method=6)
    log(f"  wrote {path.relative_to(ROOT)} ({path.stat().st_size // 1024} KB)")


def save_png(gray: np.ndarray, path: Path) -> None:
    Image.fromarray(gray, "L").save(path, optimize=True)
    log(f"  wrote {path.relative_to(ROOT)} ({path.stat().st_size // 1024} KB)")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("photo", type=Path)
    ap.add_argument("--out", type=Path, default=ROOT / "public" / "hero")
    ap.add_argument("--max-side", type=int, default=1600, help="longest side of the web layers")
    ap.add_argument("--cpu", action="store_true")
    args = ap.parse_args()

    device = "cpu" if args.cpu or not torch.cuda.is_available() else "cuda"
    out: Path = args.out
    (out / "masks").mkdir(parents=True, exist_ok=True)

    img = load_photo(args.photo, args.max_side)
    W, H = img.size
    rgb = np.asarray(img).copy()
    log(f"photo {W}x{H}, device {device}")

    depth = estimate_depth(img, device)
    masks = segment(img, device)

    person = clean(masks["person"])
    drone = clean(masks["drone"])
    # Sky: SAM's sky minus the subjects (the GPS mast and the head reach into it).
    sky = clean(masks["sky"]) & ~dilate(person | drone, 2)
    road = clean(masks["road"]) & ~person
    trees = masks["trees"] & ~sky & ~person & ~drone

    log("inpainting")
    lama = load_lama(device)
    yy = np.arange(H)[:, None] / H
    hole = dilate(person | drone, max(4, W // 160))
    # Shoes cast contact shadows that the mask misses; widen the hole at the feet.
    feet_y = bbox(person)[3] - 0.09
    hole |= dilate(person & (yy > feet_y), max(16, W // 30))
    plate = inpaint(lama, rgb, hole, device)
    # The drift region is the sky plus the inpainted patch where the drone was,
    # otherwise that patch would stay still while the clouds move around it.
    # Where the landing gear overlaps the trees, it stays out: drifting sky
    # there would paint a halo around the legs.
    k = max(4, W // 160)
    drift = fill_holes(sky | (dilate(drone, k) & ~dilate(trees | road, k + 3)))
    # An opening a little wider than a leg removes the thin leg-shaped fingers
    # that hang below the skyline.
    leg = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * k + 5, 2 * k + 5))
    drift = cv2.morphologyEx(drift.astype(np.uint8), cv2.MORPH_OPEN, leg) > 0
    # Sky plate: below the skyline, each column mirrors the real sky above it, so
    # the drift shader can move the clouds without pulling tree or person pixels
    # into the sky. (LaMa cannot invent 70% of a frame of plausible sky.)
    # The drone's area counts as sky here: without it the skyline of the columns
    # behind the drone sits above the drone, and the mirror draws a vertical streak.
    sky_plate = mirror_sky(plate, sky | dilate(drone, k))

    # Depth of the plate: the subjects are gone, so their depth is filled too,
    # row by row (ground depth is nearly constant along a row), otherwise the
    # inpainted road would move like the person.
    d8 = (depth * 255).astype(np.uint8)
    plate_depth = fill_rows(depth, hole)
    plate_depth = cv2.GaussianBlur((plate_depth * 255).astype(np.uint8), (0, 0), 1.5)

    log("exporting")
    save_webp(rgb, out / "photo.webp", 84)
    save_webp(plate, out / "plate.webp", 82)
    save_webp(sky_plate, out / "skyplate.webp", 78)
    a_person = (feather(person, 0.8) * 255).astype(np.uint8)
    a_drone = (feather(drone, 0.8) * 255).astype(np.uint8)
    save_webp(np.dstack([rgb, a_person]), out / "person.webp", 88)
    save_webp(np.dstack([rgb, a_drone]), out / "drone.webp", 88)
    # The cut-out keeps a fringe of the original sky: peel it (see defringe.py).
    from defringe import defringe

    defringe(Image.open(out / "drone.webp")).save(out / "drone.webp", "WEBP", quality=88, method=6, exact=True)
    save_png(plate_depth, out / "depth.png")
    save_png(cv2.GaussianBlur(d8, (0, 0), 1.0), out / "depth_full.png")
    save_png((feather(drift, 1.5) * 255).astype(np.uint8), out / "sky.png")
    for name, m in {"person": person, "drone": drone, "sky": sky, "road": road, "trees": trees}.items():
        save_png(m.astype(np.uint8) * 255, out / "masks" / f"{name}.png")

    # The left edge of the photo, as gradient stops, so the page's sky field can
    # continue the real photo instead of a guessed colour.
    col = rgb[:, : max(2, W // 100)].reshape(H, -1, 3).mean(axis=1)
    stops = []
    for i in range(13):
        y = min(H - 1, round(i * (H - 1) / 12))
        r, g, b = (int(v) for v in col[max(0, y - 4) : y + 5].mean(axis=0))
        stops.append({"at": round(i / 12, 3), "color": f"#{r:02x}{g:02x}{b:02x}"})

    pb, db = bbox(person), bbox(drone)
    meta = {
        "source": args.photo.name,
        "width": W,
        "height": H,
        "depthModel": DEPTH_MODEL,
        "segmentModel": SAM_MODEL,
        "inpaintModel": "big-lama",
        "person": {"bbox": pb, "depth": round(float(np.median(depth[person])), 4)},
        "drone": {
            "bbox": db,
            "depth": round(float(np.median(depth[drone])), 4),
            "anchor": [round((db[0] + db[2]) / 2, 4), round(db[3], 4)],
        },
        "skyCoverage": round(float(sky.mean()), 4),
        "leftEdge": stops,
    }
    # The site imports this file at build time (src/generated/hero-layers.json).
    gen = ROOT / "src" / "generated"
    gen.mkdir(parents=True, exist_ok=True)
    (gen / "hero-layers.json").write_text(json.dumps(meta, indent=2))
    log(f"  wrote {(gen / 'hero-layers.json').relative_to(ROOT)}")

    # Open Graph image: 1200x630, from just above the drone (GPS mast) down.
    og_w, og_h = 1200, 630
    s = og_w / W
    big = img.resize((og_w, round(H * s)), Image.LANCZOS)
    top = int(min(max(0, (min(pb[1], db[1]) - 0.02) * big.height), big.height - og_h))
    big.crop((0, top, og_w, top + og_h)).save(ROOT / "public" / "og.jpg", "JPEG", quality=85)
    log("  wrote public/og.jpg")
    return 0


if __name__ == "__main__":
    sys.exit(main())
