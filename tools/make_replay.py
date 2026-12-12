"""Build the data for the 3D flight replay from a ResilientNav-SIM run.

  python tools/make_replay.py E:/ResilientNav-Sim/runs/closed E:/ResilientNav-Sim/data/swisstopo/ch.swisstopo.swissalti3d/2m

Inputs (the run folder): truth.csv (NED metres from the truth origin), sdk/nav_output.csv (the SDK's
solution: lat, lon, height), gnss.csv (fix_type 0 = no fix), manifest.json. Terrain: swissALTI3D 2 m
tiles (swisstopo open geodata), averaged to a coarse grid.

Outputs: public/replay/flight.json (truth path, SDK solution, the GNSS-denied window, error series)
and public/replay/terrain.png (heights: R = high byte, G = low byte of a 16-bit value between lo and hi) with its metadata inside flight.json.
"""
import json, math, re, sys
from pathlib import Path
import numpy as np
import tifffile
from PIL import Image
from pyproj import Transformer

run, tiles = Path(sys.argv[1]), Path(sys.argv[2])
out = Path(__file__).resolve().parents[1] / "public" / "replay"
out.mkdir(parents=True, exist_ok=True)

man = json.load(open(run / "manifest.json"))
o = man["truth_origin"]
T = np.loadtxt(run / "truth.csv", delimiter=",", skiprows=1)
N = np.loadtxt(run / "sdk" / "nav_output.csv", delimiter=",", skiprows=1)
G = np.loadtxt(run / "gnss.csv", delimiter=",", skiprows=1)

# --- local frame: x east, y up, z south (three.js: right-handed, y up); metres from the truth origin
tt = T[:, 0] / 1e9
tn_, te_, td_ = T[:, 1], T[:, 2], T[:, 3]
lat0, lon0, h0 = o["lat_deg"], o["lon_deg"], o["h_ell_m"]
mlat = 111132.92
mlon = 111412.84 * math.cos(math.radians(lat0))

nv = N[(N[:, 1] >= 1) & (N[:, 2] != 0)]          # solutions with a position
tn = nv[:, 0] / 1e9
sn = (nv[:, 2] - lat0) * mlat
se = (nv[:, 3] - lon0) * mlon
su = nv[:, 4] - h0
ti = np.interp(tn, tt, tn_)
tj = np.interp(tn, tt, te_)
tu = -np.interp(tn, tt, td_)
err = np.hypot(sn - ti, se - tj)

# GNSS-denied window: the fixless GNSS samples
nofix = G[G[:, 12] == 0][:, 0] / 1e9
den = [float(nofix.min()), float(nofix.max())]

# --- terrain from swissALTI3D (LV95 / LN02), a grid of CELL metres around the path
CELL = 40
tr = Transformer.from_crs("EPSG:4326", "EPSG:2056", always_xy=True)
E0, N0 = tr.transform(lon0, lat0)
pad = 1500
x0, x1 = te_.min() - pad, te_.max() + pad       # east
y0, y1 = tn_.min() - pad, tn_.max() + pad       # north
nx, ny = int((x1 - x0) / CELL), int((y1 - y0) / CELL)
H = np.full((ny, nx), np.nan, dtype=np.float32)
kmE0, kmE1 = int((E0 + x0) // 1000), int((E0 + x1) // 1000)
kmN0, kmN1 = int((N0 + y0) // 1000), int((N0 + y1) // 1000)
f = CELL // 2  # 2 m pixels per cell side = CELL / 2 / ... block of CELL/2 px
used = 0
for ke in range(kmE0, kmE1 + 1):
    for kn in range(kmN0, kmN1 + 1):
        m = list(tiles.glob(f"swissalti3d_*_{ke}-{kn}_2_2056_5728.tif"))
        if not m:
            continue
        a = tifffile.imread(m[0]).astype(np.float32)       # 500 x 500, north at the top
        a[a < -1000] = np.nan
        b = a.reshape(500 // f if 500 % f == 0 else 0, f, -1, f) if 500 % f == 0 else None
        if b is None:
            raise SystemExit("CELL must divide 1000 m in whole 2 m blocks")
        c = np.nanmean(b, axis=(1, 3))                    # (500/f, 500/f)
        n = c.shape[0]
        # this tile's cells in the grid
        gx = int(round((ke * 1000 - E0 - x0) / CELL))
        gy_top = int(round((y1 - (kn * 1000 + 1000 - N0)) / CELL))
        for r in range(n):
            gy = gy_top + r
            if 0 <= gy < ny:
                xs = max(0, gx); xe = min(nx, gx + n)
                if xe > xs:
                    H[gy, xs:xe] = c[r, xs - gx:xe - gx]
        used += 1
print("tiles used", used)
fill = np.nanmin(H)
H = np.where(np.isnan(H), fill, H)
# align the heights to the run's ellipsoidal heights: the aircraft starts on the ground at the origin
gx = int((0 - x0) / CELL); gy = int((y1 - 0) / CELL)
ground0 = float(H[gy, gx])
shift = (h0 - 1.0) - ground0                              # ~1 m below the truth origin's reference height
Hm = H + shift - h0                                       # metres relative to the truth origin height
lo, hi = float(Hm.min()), float(Hm.max())
img = ((Hm - lo) / (hi - lo) * 65535).astype(np.uint16)
# 16 bits across two 8-bit channels (R = high byte, G = low byte), so a canvas reads them exactly
rgb = np.zeros((ny, nx, 3), dtype=np.uint8)
rgb[..., 0] = img >> 8
rgb[..., 1] = img & 255
Image.fromarray(rgb).save(out / "terrain.png", optimize=True)

# --- thin the series
k = max(1, int(round(0.5 / np.median(np.diff(tt)))))      # truth at 2 Hz
tsel = np.arange(0, len(tt), k)
def r(a, d=1): return [round(float(v), d) for v in a]
data = {
    "source": "ResilientNav-SIM run '%s' (%s), SDK solution as recorded in that run" % (man["scenario"], run.name),
    "duration_s": float(tt[-1]),
    "denied_s": [round(den[0], 1), round(den[1], 1)],
    "truth": {"t": r(tt[tsel], 1), "e": r(te_[tsel]), "n": r(tn_[tsel]), "u": r(-td_[tsel])},
    "sdk": {"t": r(tn, 2), "e": r(se), "n": r(sn), "u": r(su), "err": r(err, 1), "mode": [int(m) for m in nv[:, 1]]},
    "terrain": {"nx": nx, "ny": ny, "cell_m": CELL, "x0": round(x0, 1), "y1": round(y1, 1), "lo": round(lo, 1), "hi": round(hi, 1)},
}
json.dump(data, open(out / "flight.json", "w"), separators=(",", ":"))
print("flight.json", (out / "flight.json").stat().st_size // 1024, "KB; terrain.png", (out / "terrain.png").stat().st_size // 1024, "KB; grid", nx, "x", ny, "heights", round(lo), round(hi))
print("denied", den, "max error m", round(float(err.max()), 1), "samples", len(tn))
