'use client';
import { useEffect, useState } from 'react';
import { useSim } from '../../store/useSim.ts';

export function Toast() {
  const toast = useSim((s) => s.toast);
  const follow = useSim((s) => s.follow);
  const setFollow = useSim((s) => s.setFollow);
  const [shown, setShown] = useState<number | null>(null);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (toast) setShown(toast.id);
    setHeld(false);
  }, [toast]);
  // The toast stays while the pointer or the keyboard is on it.
  useEffect(() => {
    if (!toast || held) return;
    const id = setTimeout(() => setShown(null), toast.follow ? 7000 : 2800);
    return () => clearTimeout(id);
  }, [toast, held]);

  const on = !!toast && shown === toast.id;
  return (
    <div
      className={`toast glass ${on ? 'on' : ''} ${toast?.tone ?? ''}`}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <p role="status" aria-live="polite">{toast?.text}</p>
      {on && toast.follow && !follow && (
        <button onClick={() => { setFollow(true); setShown(null); }}>Follow</button>
      )}
    </div>
  );
}
