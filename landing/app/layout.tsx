import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Inter, JetBrains_Mono, Orbitron, Space_Grotesk } from 'next/font/google';
import './globals.css';

const orbitron = Orbitron({ subsets: ['latin'], weight: '700', variable: '--f-display' });
const space = Space_Grotesk({ subsets: ['latin'], weight: '600', variable: '--f-head' });
const inter = Inter({ subsets: ['latin'], variable: '--f-body' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: '500', variable: '--f-mono' });

export const metadata: Metadata = {
  title: 'Green Signal: traffic lights that think',
  description: 'AI traffic signals that give green time to match the traffic.',
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${orbitron.variable} ${space.variable} ${inter.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
