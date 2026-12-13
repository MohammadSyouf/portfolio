import { startTransition, useEffect, useState } from 'react'
import About from './components/About'
import Contact from './components/Contact'
import DroneCompanion from './components/DroneCompanion'
import DroneLidar from './components/DroneLidar'
import Skills from './components/Skills'
import Timeline from './components/Timeline'
import WaypointRail from './components/WaypointRail'
import Hero from './hero/Hero'
import { scrollToId, startScroll, ScrollTrigger } from './lib/scroll'
import LlmFeature from './projects/LlmFeature'
import ProjectList from './projects/ProjectList'
import ResilientNavFeature from './projects/ResilientNavFeature'

// The hero renders first. The sections below it mount once the browser is idle,
// in a transition, so their render and scroll setup do not delay the first
// paint. A link to a section (#about, ...) mounts them at once.
const wantsSection = () => window.location.hash.length > 1

export default function App() {
  const [sections, setSections] = useState(wantsSection)

  useEffect(() => {
    if (sections) return
    const show = () => startTransition(() => setSections(true))
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(show, { timeout: 1200 })
      return () => window.cancelIdleCallback(id)
    }
    const t = setTimeout(show, 200)
    return () => clearTimeout(t)
  }, [sections])

  // Pinned sections add space: measure again once they exist, then honour a
  // section link in the URL.
  useEffect(() => {
    if (!sections) return
    ScrollTrigger.refresh()
    const id = window.location.hash.slice(1)
    if (!id) return
    const raf = requestAnimationFrame(() => scrollToId(id, true))
    return () => cancelAnimationFrame(raf)
  }, [sections])

  useEffect(() => {
    const stop = startScroll()
    // Pinned sections measure layout: refresh once fonts and images settle.
    const refresh = () => ScrollTrigger.refresh()
    document.fonts?.ready.then(refresh)
    window.addEventListener('load', refresh)
    return () => {
      window.removeEventListener('load', refresh)
      stop()
    }
  }, [])

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <WaypointRail sections={sections} />
      <DroneLidar />
      <DroneCompanion sections={sections} />
      <main id="main">
        <Hero />
        {sections && (
          <>
            <About />
            <Skills />
            <Timeline />
            <div id="projects">
              <h2 className="sr-only">Projects</h2>
              <ResilientNavFeature />
              <LlmFeature />
            </div>
            <ProjectList />
            <Contact />
          </>
        )}
      </main>
    </>
  )
}
