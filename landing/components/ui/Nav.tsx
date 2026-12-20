'use client';
import { useEffect, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useSim, type SectionId } from '../../store/useSim.ts';

const LINKS: { href: string; label: string; sections: SectionId[] }[] = [
  { href: '#how', label: 'How it works', sections: ['detect', 'decide', 'control'] },
  { href: '#demo', label: 'Demo', sections: ['demo'] },
  { href: '#impact', label: 'Impact', sections: ['impact'] },
];

export function Nav() {
  const section = useSim((s) => s.section);
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 40);
    on();
    window.addEventListener('scroll', on, { passive: true });
    const wide = window.matchMedia('(min-width: 768px)');
    const shut = () => { if (wide.matches) menu.current?.close(); };
    wide.addEventListener('change', shut);
    return () => {
      window.removeEventListener('scroll', on);
      wide.removeEventListener('change', shut);
    };
  }, []);

  const close = () => menu.current?.close();
  const links = LINKS.map(({ href, label, sections }) => (
    <a key={href} className="link" href={href} onClick={close} aria-current={sections.includes(section) ? 'location' : undefined}>
      {label}
    </a>
  ));
  const logo = <a className="logo" href="#top" onClick={close}><i />Green Signal</a>;

  return (
    <header>
      <nav className={`nav ${scrolled ? 'glass' : ''}`} aria-label="Main">
        {logo}
        <div className="nav-links">
          {links}
          <a className="btn" href="#cta">Request demo</a>
        </div>
        <button
          type="button" className="burger" aria-label="Open menu" aria-haspopup="dialog" aria-expanded={open}
          onClick={() => { menu.current?.showModal(); setOpen(true); }}
        >
          <Menu strokeWidth={1.5} aria-hidden="true" />
        </button>
      </nav>
      {/* A modal dialog traps focus, closes on Esc and returns focus to the button. */}
      <dialog ref={menu} className="menu" aria-label="Menu" onClose={() => setOpen(false)}>
        <div className="menu-top">
          {logo}
          <button type="button" className="burger" aria-label="Close menu" onClick={close}>
            <X strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
        <nav aria-label="Menu links">
          {links}
          <a className="btn" href="#cta" onClick={close}>Request demo</a>
        </nav>
      </dialog>
    </header>
  );
}
