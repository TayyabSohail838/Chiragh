import type { NextConfig } from 'next';

// The dashboard calls /api, which is answered by the backend in ../green-signal.
const BACKEND = process.env.BACKEND_URL ?? 'http://127.0.0.1:4200';
const config: NextConfig = {
  turbopack: { root: import.meta.dirname },
  rewrites: async () => [{ source: '/api/:path*', destination: `${BACKEND}/api/:path*` }],
};
export default config;
