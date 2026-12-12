# Asset pipeline

Everything here runs offline on your own PC. The outputs are committed, so
neither the site's build nor GitHub Actions needs Python, a GPU or any models.

| Pipeline | Script | Outputs | Status |
|---|---|---|---|
| A. Hero layers (2.5D from the photo) | `tools/make_layers.py` | `public/hero/*`, `public/og.jpg`, `src/generated/hero-layers.json` | done |
| B1. Quadcopter model (F450 CAD frame + Sculta avionics) | `tools/make_quad.py` | `public/models/quad.glb` | done |
| B2. Blueprint of the quadcopter (Sculta) | `npm run assets:sculpt` | `public/blueprints/quad.svg` | done |
| C. Compression (gltf-transform, meshopt) | inside both scripts | in place | done |

## A. Hero layers

The hero is **2.5D**: one photograph, a monocular depth estimate and cut-out
layers. It is not a 3D reconstruction, and the site says so in the hero.

### Models (all downloaded on first run)

| Step | Model | Licence | Why this one |
|---|---|---|---|
| Depth | `depth-anything/Depth-Anything-V2-Small-hf` | Apache-2.0 | Base and Large are CC-BY-NC-4.0, so only Small is used |
| Masks | `facebook/sam2.1-hiera-large` (SAM 2.1) | Apache-2.0 | |
| Inpainting | big-LaMa, TorchScript build from the `simple-lama-inpainting` release | Apache-2.0 | |

Depth and masks run through Hugging Face `transformers`. The LaMa weights are
a 200 MB file fetched from
`https://github.com/enesmsahin/simple-lama-inpainting/releases/download/v0.1.0/big-lama.pt`.
Everything is cached in `tools/.cache/`, which git ignores.

### Setup (Windows, Python 3.12, NVIDIA GPU; about 5 GB on disk)

```powershell
py -3.12 -m venv tools/.venv
# torch + torchvision for your CUDA version; this is CUDA 12.8:
tools/.venv/Scripts/python -m pip install torch==2.11.0 torchvision==0.26.0 --index-url https://download.pytorch.org/whl/cu128
tools/.venv/Scripts/python -m pip install -r tools/requirements.txt
```

Without a GPU, use the CPU wheels (`--index-url https://download.pytorch.org/whl/cpu`)
and pass `--cpu`; a run takes a few minutes instead of about 30 seconds.

### Run

Put the full-resolution original in `tools/source/` (git ignores it), then:

```powershell
tools/.venv/Scripts/python tools/make_layers.py tools/source/hero.jpg
```

Options: `--max-side 1600` (longest side of the web layers; the default),
`--cpu`, `--out public/hero`.

### What it does

1. **Load** the photo, apply its EXIF rotation, and scale it so the longest side is `--max-side`.
2. **Depth**: Depth Anything V2 Small gives relative inverse depth, normalised to 0 (far) … 1 (near).
3. **Masks**: SAM 2.1 with prompts given as fractions of the frame (`PROMPTS` in the script):
   - person: a box alone selected only the hoodie, so it is the union of one point prompt per part
     (face, hood, hand, legs, shoes), clipped to a box;
   - drone: a box;
   - sky, road and trees: several positive points each.
4. **Plate**: LaMa fills the person and the drone (masks dilated; wider at the feet, to take the
   shoes' contact shadows) so that parallax never shows a hole.
5. **Sky plate**: below the skyline, each column mirrors the real sky above it. LaMa cannot
   invent 70% of a frame of sky, and the drift shader only ever samples a few pixels past the
   skyline.
6. **Drift mask** (`sky.png`): the sky, plus the patch where the drone was (so it does not stand
   still while clouds move), but not where the landing gear overlaps the trees, which would
   paint a halo.
7. **Plate depth**: the subjects' depth is filled row by row, since ground depth is nearly
   constant along a row.
8. **Export** (below), and the Open Graph image, a 1200×630 band through the drone and the face.

### Outputs

| File | Use |
|---|---|
| `public/hero/photo.webp` | the untouched photo: CSS hero base layer, point-cloud colours |
| `public/hero/plate.webp` | background without person and drone |
| `public/hero/skyplate.webp` | sky continued below the skyline, for cloud drift |
| `public/hero/person.webp`, `drone.webp` | RGBA cut-outs (rigid layers; never displaced) |
| `public/hero/depth.png` | plate depth (8-bit, bright = near) |
| `public/hero/depth_full.png` | depth with the subjects, for the point cloud |
| `public/hero/sky.png` | soft cloud-drift mask |
| `public/hero/masks/{person,drone,sky,road,trees}.png` | hard masks, one per layer |
| `src/generated/hero-layers.json` | sizes, bounding boxes, layer depths, drone anchor, left-edge colours |
| `public/og.jpg` | Open Graph image |

### Checking a run

Look at the plate with the cut-outs off: there should be no trace of the person
or the drone, and no dark blobs at the feet. If a new photo changes the
composition, adjust `PROMPTS` (fractions of width and height) and the crack
trace in `src/hero/layers.ts`, which was traced by hand along the asphalt crack.

### Current inputs

Only a 960×1280 copy of the photo exists. It is upscaled 2× with Real-ESRGAN
before the layers are made:

```sh
pip install spandrel
curl -L -o tools/.cache/RealESRGAN_x4plus.pth https://github.com/xinntao/Real-ESRGAN/releases/download/v0.1.0/RealESRGAN_x4plus.pth
tools/.venv/Scripts/python tools/enhance_photo.py tools/source/hero-960.jpg tools/source/hero-1920.png
tools/.venv/Scripts/python tools/make_layers.py tools/source/hero-1920.png
tools/.venv/Scripts/python tools/make_responsive.py
```

`enhance_photo.py` uses the general-photo model (`RealESRGAN_x4plus`,
BSD-3-Clause), runs it in tiles at 4× and reduces the result to 2×. It has no
face model, and over the head it blends 65% plain bicubic back in, so the
upscaler cannot redraw facial features. This is AI upscaling: it sharpens and
cleans, but the extra pixels are inferred, not recorded. If the original
full-resolution photo turns up, skip `enhance_photo.py` and run
`make_layers.py` on it directly; nothing else changes.

### Smaller copies for phones

After `make_layers.py`, run:

```sh
tools/.venv/Scripts/python tools/make_responsive.py
```

It writes 640 px-wide copies of the four colour layers (`*-640.webp`). The CSS
hero and the preload in `index.html` offer them through `srcset`, so phones and
1x desktops download about a third of the bytes. It also crops the drone to `public/hero/drone-mini.webp` and writes its box in the frame to `src/generated/drone-mini.json`: `DroneCompanion.tsx` starts that copy exactly on the photo's drone and flies it down the page.

## B1. Quadcopter model

`public/models/quad.glb` is the model in the projects section's exploded view.
It combines two sources:

- **Frame:** a GrabCAD community CAD assembly of the DJI F450 (the download
  `dji-f450-quadcopter-1`), which is the frame of
  the real drone. The arms, centre plates, motors, propellers and landing gear
  come from it. The archive goes, unpacked, in `tools/source/f450/`, which
  is git-ignored. The script reads `Parts/F450.stp`.
- **Avionics:** the PX4 flight controller, the GPS mast and puck, and the
  Jetson Nano box come from `sculpt/quad.sculta`. These are approximate shapes
  of the parts on the real drone.

Everything else in the CAD file is dropped, because it is not on the real drone
or is too small to read on screen:

- the Naza flight controller, PMU and LED;
- the puck GPS;
- the Zenmuse gimbal and GoPro camera;
- the battery and ESCs;
- cables and fasteners.

Run it from the repo root after `npm ci`:

```sh
pip install -r tools/requirements.txt   # cascadio, trimesh (no GPU needed)
tools/.venv/Scripts/python tools/make_quad.py
```

The script does the following:

1. Tessellates the STEP with cascadio (OpenCASCADE), using a 0.4 mm linear
   tolerance.
2. Converts the axes: Z up and forward −X in the CAD, Y up and forward +X in
   glTF.
3. Merges the meshes of each part, names them with the prefixes in
   `quadParts` (`src/content.ts`), and centres each part's geometry on its own
   node, so the exploded view can push it outward.
4. Sets the colours from the photo: red front arms and propellers, white rear
   arms and landing gear.
5. Adds the Sculta avionics, lifted to sit on the thicker F450 plates.
6. Simplifies the meshes and compresses them with gltf-transform (meshopt).
   The output is about 400 KB and loads only when the projects section is
   near.

`npm run assets:sculpt` writes only the quad's blueprint, and leaves this model
alone. The page calls the model what it is: a CAD frame with modelled
avionics, not a scan.

## B2. ResilientNav-SIM video (`public/video/`)

The ResilientNav section plays a tour recorded from the simulator itself (real-time capture, not
a render of a mock-up). Two steps, both on this PC (the sim at `E:/ResilientNav-Sim`, Unreal 5.8):

1. **Record each shot** with `tools/sim_video/record_shot.ps1` (PowerShell). It starts the sim on a
   scenario at 1920x1080, waits for the scenario to start, records the window with ffmpeg
   (desktop duplication + NVENC, 60 fps) and sends keys or mouse clicks on a schedule
   (`-Keys "12:C","20:CLICK:150:358"`). Raw shots go to `tools/.cache/simshots/` (git-ignored).
   - It forces `Scenery=Swisstopo`. The project default is Google 3D Tiles, whose frames the sim's
     licence notes allow only for local testing. A frame from Google tiles shows a "Google Maps"
     attribution bar at the bottom; if you see it, the shot must be redone.
   - The calibration lab and the sensor mounting (payload) workspace need the setup path:
     `-SetupScreen -Extra "-OpenLab"` and `-SetupScreen -Extra "-OpenPayload"`.
   - The shots used: `b_thun` (lszw_32_circuit), `c_denied` (lszw_circuit_gnss_denied, F4 plots),
     `d_night` (c182_town_night_traffic_rain), `e_lidar` (quad_warehouse_lidar,
     `LidarViewAtStart=1`), `f_cams` (lszw_32_circuit_3cam, F3), `g_planner` (quad_town, F2),
     `h_setup` (quad_town, `-SetupScreen`), `i_lab` (quad_town, `-SetupScreen -Extra "-OpenLab"`),
     `j_payload` (quad_town, `-SetupScreen -Extra "-OpenPayload"`, clicks on the Top, Side and Front views).
2. **Cut the video**: `tools/.venv/Scripts/python -I tools/sim_video/make_video.py`. It trims each
   shot and sets it on a 1280x864 frame: the footage (1280x720) on top, untouched, and a caption band
   under it in the site's own fonts (Newsreader and IBM Plex Mono, instanced from the web fonts into
   `tools/sim_video/fonts/`) and colours, with a waypoint line that marks the chapter, like the page's
   rail. It opens with the ResilientNav logo intro (`tools/sim_video/logo_intro_dark_1080p.mp4`,
   rendered by the film project's `scripts/render_logo_intro.py`), dissolves between shots and closes
   with a "coming soon" card for the SDK and the configurator. It writes `public/video/sim-tour.mp4`
   (muted, 30 fps, about 11 MB), a poster and `sim-tour-cues.json` (the captions as text, with start
   times). The shot list and captions are the `SEGMENTS` table at the top of the script.

The page loads the file only when the section is near, plays it only while it is on screen, offers a
pause button, and shows just the poster under `prefers-reduced-motion` until the visitor presses play.
Below the desktop breakpoint the caption band is cropped away and the same captions are shown as text
from `sim-tour-cues.json`, where they can be read on a phone.

## B3. Flight replay (`public/replay/`)

The 3D replay in the ResilientNav section (`src/projects/FlightReplay.tsx`, `ReplayScene.tsx`) draws one
simulated flight: the true path from `truth.csv`, the SDK's solution from `sdk/nav_output.csv`, the
GNSS-denied window from the fixless samples in `gnss.csv`, over swissALTI3D terrain.

```
tools/.venv/Scripts/python tools/make_replay.py E:/ResilientNav-Sim/runs/closed E:/ResilientNav-Sim/data/swisstopo/ch.swisstopo.swissalti3d/2m
```

Needs `tifffile`, `imagecodecs` and `pyproj` in the venv. Writes `flight.json` (about 110 KB) and `terrain.png`
(40 m cells, heights split over the R and G channels). The run used is "lszw circuit gnss denied" from 15 Nov 2026;
its SDK solution is from the SDK build of that day, and the page says so. The error shown is horizontal, against
truth. It is not the filter's own covariance (the log has none). The scene is desktop only: phones and no-WebGL
visitors get nothing in its place, and the page works without the two files.
