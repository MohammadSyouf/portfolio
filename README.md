# Portfolio: Mohammad Al-Syouf

The personal site of Mohammad Al-Syouf, a navigation and embedded engineer.
The concept is "Flight Log": the hero photograph (Mohammad and his quadcopter
on an empty road) is split into depth layers, a scan pass resolves it from a
point cloud, and the page follows the road from waypoint to waypoint.

Live: https://mohammadsyouf.github.io/portfolio/

Stack: React 19, TypeScript, Vite 8, Tailwind 4, three.js with React Three
Fiber, custom GLSL, GSAP ScrollTrigger and Lenis. It is a static site on GitHub
Pages, with no backend.

## Install and run

Needs Node 20.19+ or 22.12+ (CI uses 24).

```bash
npm install
npm run dev       # http://localhost:5173/portfolio/
npm run build     # type-check and build into dist/
npm run preview   # serve dist/ at http://localhost:4173/portfolio/
npm run lint
```

## Update the content

All CV copy lives in **`src/content.ts`**: profile, about lines, experience,
education, honors, skills, projects and links. Edit it and push to `main`; the
workflow rebuilds and redeploys. A `null` field is hidden, never shown as a
placeholder.

## Layout

```
src/
  content.ts            all site copy
  hero/                 hero: layout, WebGL scene, CSS fallback, flight path
  components/           waypoint rail and sections (about, skills, timeline, contact)
  projects/             project features: the 3D quadcopter, typed demo, list
  scenes/               3D section scenes: About flight, project models, contact globe
  lib/scroll.ts         the one scroll system (Lenis driven by GSAP's ticker)
  lib/env.ts            WebGL, mobile and reduced-motion checks
  generated/            written by tools/make_layers.py and tools/make_land.mjs
public/hero/            layer images from the asset pipeline
public/brand/           the ResilientNav mark (the project's own logo)
public/models/          .glb models from sculpt/ (meshopt-compressed)
public/blueprints/      .svg drawings from sculpt/
sculpt/                 Sculta-Pipe scripts and their build script
tools/                  offline asset pipeline (Python); see tools/README.md
.github/workflows/      build and deploy to GitHub Pages
```

## How the hero works

- **Desktop with WebGL**: `src/hero/HeroScene.tsx` (a lazy chunk, so three.js
  stays out of the initial bundle) draws the whole first screen as one 3D world.
  The photo's depth map is linear down the road, so `world.ts` reads a ground plane,
  a horizon and a vanishing point off it and gives every pixel a real place. The
  plate is a mesh displaced by that depth; the person is one flat cut-out standing
  at his own distance, never displaced or distorted. Left of the photo the ground
  goes on as a relief map, with a flight plan and three markers (`heroFacts` in
  `content.ts`). The hero is pinned while the scroll flies the camera down the road.
  On load a scan crosses the scene and resolves it from a point cloud. Rendering
  stops while the hero is off-screen.
- **Mobile, no WebGL, or reduced motion**: `HeroCss.tsx` stacks the same
  layers as images over a still of the map (`public/hero/map.webp`), with light pointer or scroll parallax (none under reduced
  motion). If the WebGL scene does not load within 4.5 s, or loses its
  context, the hero switches to this version.

## The section scenes

Each scene in `src/scenes/` is a lazy chunk inside `Stage.tsx`, which mounts it
near the viewport, stops rendering while it is off-screen, and drops it (with its
WebGL context) when it is far away. All of them are drawn in code; there are no
model files.

- **About** (`FlightScene.tsx`, desktop only): a fixed-wing aircraft over generated
  terrain. Each line of the text changes the drawing: body axes, GPS fixes and the
  fused track, a long flight, the camera's ground footprint, the uncertainty shell.
- **Projects 03 to 05** (`ProjectScene.tsx`): the SUMO robot tracks its opponent, the
  multirotor throws an extinguisher ball, and a control glove leads the firefighter
  robot over a drawn radio link. The SUMO robot (`SumoRobot.tsx`) is modelled from
  photographs and the firefighter robot (`FirefighterRobot.tsx`) from its CAD drawing,
  both by eye. The glove (`ControlGlove.tsx`) and the multirotor are illustrations.
  The page labels each.
- **Contact** (`GlobeScene.tsx`): 24 satellites on six planes, with a link from
  Amman to each one above its horizon. The land points come from
  `tools/make_land.mjs` (Natural Earth outlines, public domain).

With reduced motion the project models and the globe are still frames and the About
flight is not loaded. A switch in the footer turns all animation off or on.

## Asset pipeline

The hero layers (depth map, masks, inpainted plate, cut-outs) come from
`tools/make_layers.py`, which uses Depth Anything V2 Small, SAM 2.1 and
big-LaMa. Setup, exact commands and model licences are in
[`tools/README.md`](tools/README.md). Its outputs are committed, so building
the site never needs Python.

### Models and blueprints (Sculta)

`sculpt/*.sculta` are Sculta-Pipe scripts:

- `quad.sculta`: the quadcopter from the photo, as an approximate
  F450-class model. It provides the quad blueprint and the avionics (PX4
  flight controller, GPS mast, Jetson Nano) of the 3D model.

The 3D quadcopter itself (`public/models/quad.glb`) is built by
`tools/make_quad.py` from a CAD model of the F450 frame plus those avionics; see
[`tools/README.md`](tools/README.md#b1-quadcopter-model).

Regenerate the other models and every drawing with:

```sh
npm run assets:sculpt
```

`sculpt/build.mjs` runs `sculta eval --strict --scene` for each script. It
writes a multi-part `.glb` and a three-view `.svg`, restyles the drawing to the
site palette, and compresses the `.glb` with gltf-transform (meshopt). The page
loads the models with Drei's `useGLTF`. All motion and materials are done in
R3F.

Sculta (`sculta-3d`, GPL-3.0) is a dev dependency and runs only at build
time. None of its code ships in the site. The outputs are committed. If a
model or drawing is missing, its section falls back to text, or to the
blueprint image in place of the 3D model.

The models are drawings, not scans: the page labels them that way.

## Quality checks

Lighthouse 13.8 on the live site, 2026-12-12 (performance / accessibility /
best practices / SEO):

| Run | Scores | LCP | TBT |
|---|---|---|---|
| Desktop, motion on (WebGL hero) | 100 / 100 / 100 / 100 | 0.4 s | 10 ms |
| Desktop, reduced motion | 100 / 100 / 100 / 100 | 0.3 s | 80 ms |
| Mobile, motion on | 97 / 100 / 100 / 100 | 1.5 s | 190 ms |
| Mobile, reduced motion | 98 / 100 / 100 / 100 | 1.5 s | 150 ms |

Initial JS is 135 KB gzipped. three.js and R3F (about 245 KB gzipped) load
only for the WebGL hero and the 3D model. Headless Chrome reports reduced
motion by default, so to test the WebGL path, emulate
`prefers-reduced-motion: no-preference` (for example, Lighthouse driven
through puppeteer).

## Deploy (GitHub Pages)

One-time setup, in this order:

```bash
gh repo create portfolio --public --source . --push
# Pages must be switched to "GitHub Actions" before a deploy can succeed;
# the first run, started by the push above, fails at configure-pages.
gh api -X POST repos/MohammadSyouf/portfolio/pages -f build_type=workflow
gh workflow run deploy.yml
```

After that, every push to `main` runs `.github/workflows/deploy.yml`: lint,
build, and publish `dist/` to Pages.

The Vite `base` is `/portfolio/` (`vite.config.ts`). If you rename the repo,
change it. With a custom domain, set it to `/`, add `public/CNAME` with the
domain, and set the domain under the repo's Settings → Pages.
