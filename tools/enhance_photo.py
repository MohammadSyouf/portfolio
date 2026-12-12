"""Upscale the hero photo 2x with Real-ESRGAN (x4plus), for tools/make_layers.py.

This is AI upscaling of the only copy of the photo that exists (960x1280). It
makes the photo sharper and cleaner at large sizes, but it cannot recover
detail the camera never recorded: the extra pixels are inferred. A real
full-resolution original is always better; replace this step with it if one
turns up.

The model is Real-ESRGAN `RealESRGAN_x4plus` (BSD-3-Clause, general photos, no
face model: face-restoration models redraw faces, and this site never
alters the face). The image is run at 4x in tiles, then reduced to 2x with
Lanczos, which hides the model's sharpening halos. Over the person (the mask
from a first make_layers.py pass is not needed) the result is blended with a
plain bicubic 2x by FACE_BLEND, so the upscaler cannot redraw features.

Setup, once:
    pip install spandrel            # loads the weights; torch is already installed
    curl -L -o tools/.cache/RealESRGAN_x4plus.pth \
      https://github.com/xinntao/Real-ESRGAN/releases/download/v0.1.0/RealESRGAN_x4plus.pth

Run:
    tools/.venv/Scripts/python tools/enhance_photo.py tools/source/hero-960.jpg tools/source/hero-1920.png

Other photos: give each face as --head left,top,right,bottom (fractions), e.g. the
Orange award photo (two people):
    tools/.venv/Scripts/python tools/enhance_photo.py tools/source/orange-award.jpg tools/source/orange-2x.png \
      --head 0.46,0.13,0.59,0.36 --head 0.67,0.2,0.8,0.4
"""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from spandrel import ImageModelDescriptor, ModelLoader

ROOT = Path(__file__).resolve().parent.parent
WEIGHTS = ROOT / "tools/.cache/RealESRGAN_x4plus.pth"
TILE = 320  # input pixels per tile (fits 8 GB comfortably)
PAD = 24  # context around each tile, discarded afterwards
# Fraction of the plain-bicubic image mixed in over the face and head (0 = model only).
FACE_BLEND = 0.65
# Head region in fractions of the frame: (left, top, right, bottom). Taken from the photo.
HEAD = (0.64, 0.30, 0.90, 0.52)


def upscale_x4(model: ImageModelDescriptor, img: Image.Image, device: str) -> Image.Image:
    arr = np.asarray(img.convert("RGB"), dtype=np.float32) / 255.0
    h, w, _ = arr.shape
    out = np.zeros((h * 4, w * 4, 3), np.float32)
    for y in range(0, h, TILE):
        for x in range(0, w, TILE):
            y0, x0 = max(0, y - PAD), max(0, x - PAD)
            y1, x1 = min(h, y + TILE + PAD), min(w, x + TILE + PAD)
            tile = torch.from_numpy(arr[y0:y1, x0:x1]).permute(2, 0, 1)[None].to(device)
            with torch.inference_mode():
                res = model(tile)[0].permute(1, 2, 0).clamp(0, 1).cpu().numpy()
            ty, tx = (y - y0) * 4, (x - x0) * 4
            hh, ww = min(TILE, h - y) * 4, min(TILE, w - x) * 4
            out[y * 4 : y * 4 + hh, x * 4 : x * 4 + ww] = res[ty : ty + hh, tx : tx + ww]
    return Image.fromarray((out * 255 + 0.5).astype(np.uint8))


def feather(shape: tuple[int, int], box: tuple[float, float, float, float], soft: float) -> np.ndarray:
    """Soft-edged rectangle mask, 1 inside `box` (fractions), 0 outside."""
    h, w = shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    l, t, r, b = box[0] * w, box[1] * h, box[2] * w, box[3] * h
    s = soft * min(h, w)
    d = np.minimum.reduce([xx - l, r - xx, yy - t, b - yy])
    return np.clip(d / s, 0, 1)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("src", type=Path)
    ap.add_argument("dst", type=Path)
    ap.add_argument(
        "--head",
        action="append",
        type=lambda t: tuple(float(v) for v in t.split(",")),
        help="a head box as left,top,right,bottom fractions of the frame (repeat per person); default: the hero photo's",
    )
    ap.add_argument("--no-blend", action="store_true", help="model output everywhere, face included")
    args = ap.parse_args()

    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = ModelLoader().load_from_file(WEIGHTS)
    assert isinstance(model, ImageModelDescriptor) and model.scale == 4
    model.to(device).eval()

    img = Image.open(args.src).convert("RGB")
    target = (img.width * 2, img.height * 2)
    ai = upscale_x4(model, img, device).resize(target, Image.LANCZOS)
    if not args.no_blend:
        plain = img.resize(target, Image.BICUBIC)
        heads = args.head or [HEAD]
        m = np.maximum.reduce([feather((target[1], target[0]), hb, 0.03) for hb in heads])[..., None] * FACE_BLEND
        mixed = np.asarray(ai, np.float32) * (1 - m) + np.asarray(plain, np.float32) * m
        ai = Image.fromarray(np.clip(mixed + 0.5, 0, 255).astype(np.uint8))
    args.dst.parent.mkdir(parents=True, exist_ok=True)
    ai.save(args.dst)
    print(f"{args.src.name} {img.size} -> {args.dst.name} {ai.size}")


if __name__ == "__main__":
    main()
