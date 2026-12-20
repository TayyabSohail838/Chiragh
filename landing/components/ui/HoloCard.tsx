'use client';
import { Eye, EyeOff, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { anchor } from '../../lib/anchor.ts';
import { useSim, type CardData } from '../../store/useSim.ts';

const WIDTH = 240;
const GAP = 64;
const EDGE = 8;
const TOP = 72;
const BOTTOM = 96;

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export function HoloCard() {
  const selected = useSim((s) => s.selected);
  const card = useSim((s) => s.card);
  const select = useSim((s) => s.select);
  const open = !!selected;

  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') select(null); };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [open, select]);

  return (
    <>
      <p className="sr-only" aria-live="polite">{selected && card ? `${card.title} details open` : ''}</p>
      {selected && card && <Panel key={`${selected.kind}:${selected.id}`} card={card} onClose={() => select(null)} />}
    </>
  );
}

function Panel({ card, onClose }: { card: CardData; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const leader = useRef<SVGSVGElement>(null);
  const path = useRef<SVGPathElement>(null);
  const dot = useRef<SVGCircleElement>(null);
  const vision = useSim((s) => s.vision);
  const toggleVision = useSim((s) => s.toggleVision);

  useEffect(() => {
    let frame = 0;
    let side = 1; // 1 = card right of the object, -1 = left
    const place = () => {
      frame = requestAnimationFrame(place);
      const el = box.current;
      if (!el || !leader.current || !path.current || !dot.current) return;
      const visibility = anchor.visible ? 'visible' : 'hidden';
      el.style.visibility = leader.current.style.visibility = visibility;
      if (!anchor.visible) return;

      const { x, y } = anchor;
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const h = el.offsetHeight;
      const maxTop = Math.max(TOP, vh - h - BOTTOM);
      let left: number;
      let top: number;
      let d: string;

      if (vw < 768) {
        // No room beside the object: put the card above or below it.
        left = clamp(x - WIDTH / 2, EDGE, vw - WIDTH - EDGE);
        top = clamp(y > vh / 2 ? y - h - 48 : y + 48, TOP, maxTop);
        d = `M${x} ${y}L${clamp(x, left + 14, left + WIDTH - 14)} ${top > y ? top : top + h}`;
      } else {
        const fitsRight = x + GAP + WIDTH <= vw - EDGE;
        const fitsLeft = x - GAP - WIDTH >= EDGE;
        if (side === 1 && !fitsRight && fitsLeft) side = -1;
        else if (side === -1 && !fitsLeft && fitsRight) side = 1;
        left = clamp(side === 1 ? x + GAP : x - GAP - WIDTH, EDGE, vw - WIDTH - EDGE);
        top = clamp(y - h / 2 + 32, TOP, maxTop);
        const endX = side === 1 ? left : left + WIDTH;
        const endY = clamp(y, top + 14, top + h - 14);
        d = `M${x} ${y}L${endX - side * 20} ${endY}L${endX} ${endY}`;
      }

      el.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      path.current.setAttribute('d', d);
      dot.current.setAttribute('cx', String(x));
      dot.current.setAttribute('cy', String(y));
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, []);

  const ring = card.ring;
  return (
    <>
      <svg ref={leader} className="leader" aria-hidden="true">
        <path ref={path} pathLength="1" />
        <circle ref={dot} r="4" />
      </svg>
      <div ref={box} className="holo" role="dialog" aria-label={card.title}>
        <div className="holo-panel glass">
          <header>
            <h2>{card.title}</h2>
            <button onClick={onClose} aria-label="Close details"><X size={16} strokeWidth={1.5} aria-hidden="true" /></button>
          </header>
          {ring && (
            <div className={`ring ${ring.tone}`}>
              <svg viewBox="0 0 44 44" aria-hidden="true">
                <circle cx="22" cy="22" r="19" />
                <circle cx="22" cy="22" r="19" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - clamp(ring.total ? ring.left / ring.total : 0, 0, 1)} />
              </svg>
              <span>{Math.ceil(ring.left)}s</span>
            </div>
          )}
          <dl>
            {card.rows.map((row, i) => (
              <div key={row.label} className="row" style={{ animationDelay: `${180 + i * 20}ms` }}>
                <dt>{row.label}</dt>
                <dd className={row.tone}>{row.value}</dd>
              </div>
            ))}
          </dl>
          {card.bars && (
            <ul>
              {card.bars.map((bar, i) => (
                <li key={bar.label} className="row" style={{ animationDelay: `${180 + (card.rows.length + i) * 20}ms` }}>
                  <span>{bar.label}</span>
                  <i><b style={{ width: `${clamp(bar.max ? bar.value / bar.max : 0, 0, 1) * 100}%` }} /></i>
                  <span>{bar.value}</span>
                </li>
              ))}
            </ul>
          )}
          {card.note && <p className="note">{card.note}</p>}
          {card.vision && (
            <button className="vision" onClick={toggleVision} aria-pressed={vision}>
              {vision ? <Eye size={16} strokeWidth={1.5} aria-hidden="true" /> : <EyeOff size={16} strokeWidth={1.5} aria-hidden="true" />}
              AI vision {vision ? 'on' : 'off'}
            </button>
          )}
        </div>
      </div>
    </>
  );
}
