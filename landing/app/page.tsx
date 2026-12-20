'use client';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { Hero, HowItWorks } from '../components/sections/Sections.tsx';
import { HUD } from '../components/ui/HUD.tsx';

const CityCanvas = dynamic(() => import('../components/scene/CityCanvas.tsx'), {
  ssr: false,
  loading: () => <div className="loader" aria-label="Loading the city" />,
});

export default function Page() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 40);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <>
      <div className="city" aria-hidden="true"><CityCanvas /></div>
      <nav className={scrolled ? 'glass' : ''}>
        <a className="logo" href="#top"><i />Green Signal</a>
        <a href="#how">How it works</a>
      </nav>
      <main id="top">
        <Hero />
        <HowItWorks />
      </main>
      <HUD />
    </>
  );
}
