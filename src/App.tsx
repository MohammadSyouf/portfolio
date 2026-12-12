import { useEffect } from 'react'
import About from './components/About'
import Contact from './components/Contact'
import Skills from './components/Skills'
import Timeline from './components/Timeline'
import WaypointRail from './components/WaypointRail'
import Hero from './hero/Hero'
import { startScroll, ScrollTrigger } from './lib/scroll'
import LlmFeature from './projects/LlmFeature'
import ProjectList from './projects/ProjectList'
import ResilientNavFeature from './projects/ResilientNavFeature'

export default function App() {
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
      <WaypointRail />
      <main id="main">
        <Hero />
        <About />
        <Skills />
        <Timeline />
        <LlmFeature />
        <ResilientNavFeature />
        <ProjectList />
        <Contact />
      </main>
    </>
  )
}
