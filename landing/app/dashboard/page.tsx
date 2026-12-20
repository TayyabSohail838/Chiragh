import type { Metadata } from 'next';
import { Dashboard } from './Dashboard.tsx';
import './dashboard.css';

export const metadata: Metadata = { title: 'Green Signal: live dashboard' };

export default function Page() {
  return <Dashboard />;
}
