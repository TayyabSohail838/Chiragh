'use client';
import { useEffect, useRef } from 'react';

/** A number that counts to its new value over 400ms. Writes the DOM directly. */
export function Count({ value, digits = 0, suffix = '' }: { value: number; digits?: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef<number | null>(null);
  useEffect(() => {
    const write = (n: number) => {
      shown.current = n;
      if (ref.current) ref.current.textContent = n.toFixed(digits) + suffix;
    };
    const from = shown.current;
    if (from === null || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      write(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 400));
      write(from + (value - from) * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, digits, suffix]);
  return <span ref={ref} />;
}
