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

The CV behind the download buttons is `public/Mohammad_Al-Syouf_CV.pdf`, printed from
`tools/cv/cv.html` (how is at the top of that file). It is public, so it carries no phone
number.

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
  goes on as a relief map with a flight plan. The hero is pinned while the scroll flies
  the camera along it, past three stops (`heroFacts` in `content.ts`): each figure
  grows as it nears, tells its story, and has its own drawing. `WAY` in `HeroScene.tsx`
  sets the pace. The drone leads the camera from stop to stop.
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

- **About** (`FlightScene.tsx`, desktop only): a fixed-wing survey aircraft with a camera
  gimbal (`Aircraft.tsx`, lofted in code, also over the hero's second stop) over generated
  terrain. Each line of the text changes the drawing: body axes, GPS fixes and the
  fused track, a long flight, the camera's ground footprint, the uncertainty shell.
- **Projects 03 to 05** (`ProjectScene.tsx`): the SUMO robot tracks its opponent, the
  multirotor throws an extinguisher ball, and a control glove leads the firefighter
  robot over a drawn radio link. The SUMO robot (`SumoRobot.tsx`) is modelled from
  photographs and the firefighter robot (`FirefighterRobot.tsx`) from its CAD drawing,
  both by eye. The glove (`ControlGlove.tsx`) and the multirotor are illustrations.
  The page labels each.
- **Flight log** (`MarsnavScene.tsx`): the MARSNAV unit, modelled by eye from a picture
  of the product. The pointer tilts it, and it reads out its own roll, pitch and yaw. An
  experience item with a `model` in `content.ts` shows it.
- **Contact** (`GlobeScene.tsx`): 24 satellites on six planes, with a link from
  Amman to each one above its horizon. The land points come from
  `tools/make_land.mjs` (Natural Earth outlines, public domain).

With reduced motion the project models and the globe are still frames and the About
flight is not loaded. A visitor whose system asks for reduced motion can turn it on in the hero.

## Asset pipeline

The hero layers (depth map, masks, inpainted plate, cut-outs) come from
`tools/make_layers.py`, which uses Depth Anything V2 Small, SAM 2.1 and
big-LaMa. Setup, exact commands and model licences are in
[`tools/README.md`](tools/README.md). Its outputs are committed, so building
the site never needs Python.

### Quadcopter model

`public/models/quad.glb` is built by `tools/make_quad.py` from a CAD model of the F450
frame plus avionics (PX4 flight controller, GPS mast, Jetson Nano); see
[`tools/README.md`](tools/README.md#b1-quadcopter-model). The avionics come from
`sculpt/quad.sculta`, a Sculta-Pipe script:

```sh
npm run assets:sculpt   # writes tools/.cache/quad_sculta.glb, for make_quad.py
```

Sculta (`sculta-3d`, GPL-3.0) is a dev dependency and runs only at build time. None of
its code ships in the site. The page loads the model with Drei's `useGLTF`; all motion
and materials are done in R3F. If the model is missing, or on phones, the section shows
the drone from the photo and the part notes. The model is not a scan, and the page says so.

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
