'use client';
import dynamic from 'next/dynamic';
import { CTA, Demo, Emergency, Features, Footer, Hero, HowItWorks, Impact, Problem } from '../components/sections/Sections.tsx';
import { useActiveSection } from '../components/sections/useActiveSection.ts';
import { HoloCard } from '../components/ui/HoloCard.tsx';
import { HUD } from '../components/ui/HUD.tsx';
import { Nav } from '../components/ui/Nav.tsx';

const CityCanvas = dynamic(() => import('../components/scene/CityCanvas.tsx'), {
  ssr: false,
  loading: () => <div className="loader" aria-label="Loading the city" />,
});

export default function Page() {
  useActiveSection();
  return (
    <>
      <div className="city" aria-hidden="true"><CityCanvas /></div>
      <Nav />
      <main id="top">
        <Hero />
        <Problem />
        <HowItWorks />
        <Demo />
        <Emergency />
        <Impact />
        <Features />
        <CTA />
      </main>
      <Footer />
      <HUD />
      <HoloCard />
    </>
  );
}
