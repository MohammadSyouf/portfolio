import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// The site is served from https://mohammadsyouf.github.io/portfolio/, so every
// asset URL is prefixed with /portfolio/. If the repo is renamed, change this
// value; with a custom domain, set it to '/'.
export default defineConfig({
  base: '/portfolio/',
  plugins: [react(), tailwindcss()],
  // The lazy hero chunk (three.js + R3F) is ~250 KB gzipped by design.
  build: { chunkSizeWarningLimit: 1000 },
})
