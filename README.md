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
  components/           waypoint rail and sections
  lib/scroll.ts         the one scroll system (Lenis driven by GSAP's ticker)
  lib/env.ts            WebGL, mobile and reduced-motion checks
  generated/            written by tools/make_layers.py
public/hero/            layer images from the asset pipeline
tools/                  offline asset pipeline (Python); see tools/README.md
.github/workflows/      build and deploy to GitHub Pages
```

## How the hero works

- **Desktop with WebGL**: `src/hero/HeroScene.tsx` (a lazy chunk, so three.js
  stays out of the initial bundle) composites plate, drone and person in one
  fragment shader, with per-pixel depth parallax on the plate and one rigid
  offset each for the drone and the person. The person is never displaced or
  distorted. Clouds drift inside the sky mask only. On load, a point cloud
  built from the depth map converges as a scan line passes, revealing the
  photograph. Rendering stops while the hero is off-screen.
- **Mobile, no WebGL, or reduced motion**: `HeroCss.tsx` stacks the same
  layers as images, with light pointer or scroll parallax (none under reduced
  motion). If the WebGL scene does not load within 4.5 s, or loses its
  context, the hero switches to this version.

## Asset pipeline

The hero layers (depth map, masks, inpainted plate, cut-outs) come from
`tools/make_layers.py`, which uses Depth Anything V2 Small, SAM 2.1 and
big-LaMa. Setup, exact commands and model licences are in
[`tools/README.md`](tools/README.md). Its outputs are committed, so building
the site never needs Python.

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
