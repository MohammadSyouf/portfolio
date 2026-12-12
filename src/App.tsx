import { useEffect } from 'react'
import Sections from './components/Sections'
import WaypointRail from './components/WaypointRail'
import Hero from './hero/Hero'
import { startScroll } from './lib/scroll'

export default function App() {
  useEffect(() => startScroll(), [])

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <WaypointRail />
      <main id="main">
        <Hero />
        <Sections />
      </main>
    </>
  )
}
