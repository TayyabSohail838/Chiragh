'use client';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Clock, Cpu, Footprints, LayoutDashboard, ScanEye, Siren, Waves, Zap } from 'lucide-react';
import { useSim, type SectionId } from '../../store/useSim.ts';
import { CountUp } from './CountUp.tsx';

const SOURCE = 'From our in-browser simulation, with north–south roads set much busier than east–west.';

function Section({ id, side = 'left', eyebrow, title, children }: {
  id: SectionId; side?: 'left' | 'right'; eyebrow: string; title: string; children: ReactNode;
}) {
  return (
    <section id={id} data-section={id} className={`panel ${side}`} aria-labelledby={`${id}-title`}>
      <div className="copy">
        <p className="eyebrow">{eyebrow}</p>
        <h2 id={`${id}-title`}>{title}</h2>
        {children}
      </div>
    </section>
  );
}

export function Hero() {
  return (
    <section id="hero" data-section="hero" className="panel left" aria-labelledby="hero-title">
      <div className="copy">
        <p className="eyebrow">// AI traffic control</p>
        <h1 id="hero-title">
          <span><b>Traffic lights</b></span>
          <span><b>that <em>think.</em></b></span>
        </h1>
        <p>Green Signal reads live traffic and times every light to match it, so busy roads get more green and empty roads get less.</p>
        <div className="actions">
          <a className="btn" href="#how">See it work ↓</a>
          <a className="btn btn-ghost" href="#cta">Request a demo</a>
        </div>
        <p className="hint">◉ Click anything in the city</p>
      </div>
    </section>
  );
}

export function Problem() {
  return (
    <Section id="problem" side="right" eyebrow="// 01 — The problem" title="Fixed timers don't see traffic.">
      <p>A fixed timer gives each direction the same green, whether the road is full or empty. While this section is on screen, the city behind it runs that way.</p>
      <ul className="chips">
        <li className="card"><strong className="bad"><CountUp to={14} prefix="~" suffix=" s" /></strong>average wait with a 20 s fixed timer</li>
        <li className="card"><strong className="good"><CountUp to={7} prefix="~" suffix=" s" /></strong>average wait with AI</li>
        <li className="card"><strong className="bad"><CountUp to={50} prefix="~" suffix=" s" /></strong>typical ambulance trip on the fixed timer</li>
      </ul>
      <p className="note">{SOURCE}</p>
    </Section>
  );
}

const STEPS = [
  { id: 'detect', n: '01', title: 'Detect', Icon: ScanEye, text: 'The AI counts the vehicles in every lane and how long they have waited.' },
  { id: 'decide', n: '02', title: 'Decide', Icon: Cpu, text: 'It scores each direction by queue size and wait time and picks the green time.' },
  { id: 'control', n: '03', title: 'Control', Icon: Zap, text: 'Signals switch and coordinate a green wave across junctions.' },
] as const;

/** The panel stays pinned while three screen-high markers scroll past it, one per step. */
export function HowItWorks() {
  const section = useSim((s) => s.section);
  const found = STEPS.findIndex((s) => s.id === section);
  const after = ['demo', 'emergency', 'impact', 'features', 'cta'].includes(section);
  const active = found >= 0 ? found : after ? 2 : 0;
  return (
    <div id="how" className="how">
      <div className="how-pin">
        <div className="copy">
          <p className="eyebrow">// 02 — How it works</p>
          <h2>Detect. Decide. Control.</h2>
          <ol className="steps">
            {STEPS.map(({ id, n, title, Icon, text }, i) => (
              <li key={id} className={`card ${i === active ? 'on' : ''}`} aria-current={i === active ? 'step' : undefined}>
                <Icon className="icon" size={24} strokeWidth={1.5} aria-hidden="true" />
                <h3 id={`${id}-title`}><span>{n}</span> {title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
          <p className="note">The city behind this page is a simulation running in your browser. It is not connected to any real road.</p>
        </div>
      </div>
      <div className="how-steps">
        {STEPS.map(({ id }) => <section key={id} id={id} data-section={id} aria-labelledby={`${id}-title`} />)}
      </div>
    </div>
  );
}

export function Demo() {
  return (
    <Section id="demo" side="right" eyebrow="// 03 — Live demo" title="Take control.">
      <ul className="keys card">
        <li><kbd>Click</kbd> a light to see why it is green</li>
        <li>Switch <kbd>AI / Fixed</kbd> in the bar below and watch the wait time</li>
        <li><kbd>Send an ambulance</kbd> and watch the corridor clear</li>
      </ul>
    </Section>
  );
}

export function Emergency() {
  const ambulance = useSim((s) => s.ambulance);
  const mode = useSim((s) => s.mode);
  const paused = useSim((s) => s.paused);
  const request = useSim((s) => s.requestAmbulance);
  const { active, cooldown, cleared, total, saved, seconds } = ambulance;
  return (
    <Section id="emergency" eyebrow="// 04 — Emergency priority" title="Every second counts.">
      <p>When an ambulance is on its way, the AI turns its path green, junction by junction.</p>
      <dl className="readout card" aria-live="polite">
        <div><dt>Corridor cleared</dt><dd>{cleared}/{total}</dd></div>
        <div><dt>Time saved</dt><dd className={saved !== null && saved > 0 ? 'good' : ''}>{saved === null ? '—' : `${Math.round(saved)} s`}</dd></div>
        <div><dt>Trip time</dt><dd>{seconds === null ? '—' : `${Math.round(seconds)} s`}</dd></div>
      </dl>
      <div className="actions">
        <button type="button" className="btn" onClick={request} disabled={active || cooldown > 0}>
          <Siren size={18} strokeWidth={1.5} aria-hidden="true" />
          {active ? 'Ambulance on the way' : 'Send ambulance'}
        </button>
      </div>
      {mode === 'fixed' && <p className="note">The fixed timer is on, so the ambulance waits at red lights. Switch to AI in the bar below.</p>}
      {paused && <p className="note">The simulation is paused. Resume it to see the ambulance move.</p>}
    </Section>
  );
}

export function Impact() {
  return (
    <Section id="impact" side="right" eyebrow="// 05 — Impact" title="About half the waiting.">
      <ul className="numbers">
        <li className="card"><strong><CountUp to={7} prefix="~" suffix=" s" /></strong>average wait with AI, against about 14 s with a 20 s fixed timer</li>
        <li className="card"><strong><CountUp to={60} prefix="~" suffix="/min" /></strong>cars get through, both ways: about the same with AI or the fixed timer</li>
        <li className="card"><strong><CountUp to={18} prefix="~" suffix=" s" /></strong>ambulance trip with AI, against a typical 50 s on the fixed timer (29–76 s over 12 runs)</li>
        <li className="card"><strong><CountUp to={0} /></strong>stops by the ambulance under AI in those runs</li>
      </ul>
      <p className="note">{SOURCE} Not measured on real roads.</p>
    </Section>
  );
}

const FEATURES = [
  { Icon: ScanEye, title: 'Density detection', text: 'Green time follows the number of cars waiting.' },
  { Icon: Siren, title: 'Emergency priority', text: 'A green corridor ahead of an ambulance.' },
  { Icon: Waves, title: 'Green-wave coordination', text: 'Neighbouring junctions get ready for the traffic coming their way.' },
  { Icon: Clock, title: 'Time-of-day profiles', text: 'Different settings for rush hour and night.', planned: true },
  { Icon: Footprints, title: 'Pedestrian safety', text: 'Crossing time for people on foot.', planned: true },
  { Icon: LayoutDashboard, title: 'City dashboard', text: 'Every junction on one screen.', planned: true },
];

export function Features() {
  return (
    <Section id="features" eyebrow="// 06 — Features" title="What it does, and what comes next.">
      <ul className="features">
        {FEATURES.map(({ Icon, title, text, planned }) => (
          <li key={title} className="card lift">
            <Icon className="icon" size={24} strokeWidth={1.5} aria-hidden="true" />
            <h3>{title}</h3>
            {planned && <span className="tag">Planned</span>}
            <p>{text}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function CTA() {
  const [sent, setSent] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSent(true);
  };
  return (
    <Section id="cta" side="right" eyebrow="// 07 — Get started" title="Bring smart signals to your city.">
      <form className="demo-form card" onSubmit={submit}>
        <label htmlFor="email">Email</label>
        <div>
          <input id="email" type="email" required autoComplete="email" placeholder="you@example.com" onChange={() => setSent(false)} />
          <button type="submit" className="btn">Request a demo</button>
        </div>
        <p role="status">{sent ? 'Demo requests are not connected yet. Nothing was sent.' : ''}</p>
      </form>
    </Section>
  );
}

export function Footer() {
  return (
    <footer className="foot glass">
      <a className="logo" href="#top"><i />Green Signal</a>
      <a href="#how">How it works</a>
      <a href="#demo">Demo</a>
      <a href="#impact">Impact</a>
      <a href="https://github.com/TayyabSohail838/Chiragh" target="_blank" rel="noreferrer">GitHub</a>
      <small>© 2026 Green Signal</small>
    </footer>
  );
}
