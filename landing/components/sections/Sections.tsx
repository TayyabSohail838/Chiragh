const STEPS = [
  ['01', 'Detect', 'Cameras and AI count every vehicle in every lane.'],
  ['02', 'Decide', 'The AI scores each direction by queue size and wait time and picks the green time.'],
  ['03', 'Control', 'Signals switch and follow the traffic, junction by junction.'],
];

export function Hero() {
  return (
    <section className="hero">
      <div className="copy">
        <p className="eyebrow">// AI traffic control</p>
        <h1>
          <span><b>Traffic lights</b></span>
          <span><b>that <em>think.</em></b></span>
        </h1>
        <p>Green Signal reads live traffic and times every light to match it, so busy roads get more green and empty roads get less.</p>
        <div className="actions">
          <a className="btn" href="#how">See how it works ↓</a>
        </div>
        <p className="hint">◉ Switch AI / Fixed below and watch the queues</p>
      </div>
    </section>
  );
}

export function HowItWorks() {
  return (
    <section id="how" className="how">
      <div className="copy">
        <p className="eyebrow">// How it works</p>
        <h2>Count. Decide. Switch.</h2>
        <ol>
          {STEPS.map(([n, title, text]) => (
            <li key={n} className="glass">
              <span>{n}</span>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
        <p className="note">The city behind this page is a simulation running in your browser. It is not connected to any real road.</p>
      </div>
    </section>
  );
}
