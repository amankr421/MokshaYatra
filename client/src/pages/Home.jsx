import React from 'react'
import Hero from '../components/home/Hero'
import About from '../components/home/About'
import Packages from '../components/home/Packages'
import RitualImportance from '../components/home/RitualImportance'
import History from '../components/home/History'
import Gallery from '../components/home/Gallery'
import Celebrity from '../components/home/Celebrity'
import Testimonials from '../components/home/Testimonials'
import Contact from '../components/home/Contact'
import MapSection from '../components/home/MapSection'
import FAQ from '../components/home/FAQ'
import HomeTourism from '../tourism/HomeTourism'

export default function Home() {
  return (
    <>
      <Hero />
      <HomeTourism />
      <About />
      <Packages />
      <RitualImportance />
      <History />
      <Celebrity />
      <Gallery />
      <Testimonials />
      <FAQ />
      <Contact />
      <MapSection />
    </>
  )
}
