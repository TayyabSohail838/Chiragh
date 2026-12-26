import type { Metadata } from 'next';
import { Junction } from './Junction.tsx';
import '../dashboard.css';

export const metadata: Metadata = { title: 'Green Signal: one camera, four roads' };

export default function Page() {
  return <Junction />;
}
