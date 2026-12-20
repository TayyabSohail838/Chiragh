'use client';
import { useEffect } from 'react';
import { useSim, type SectionId } from '../../store/useSim.ts';

/** Tells the store which section is in the middle of the screen; the camera follows it. */
export function useActiveSection() {
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      const middle = window.innerHeight / 2;
      for (const el of document.querySelectorAll<HTMLElement>('[data-section]')) {
        const { top, bottom } = el.getBoundingClientRect();
        if (top <= middle && bottom > middle) {
          useSim.getState().setSection(el.dataset.section as SectionId);
          return;
        }
      }
    };
    const queue = () => { frame ||= requestAnimationFrame(read); };
    read();
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
    };
  }, []);
}
