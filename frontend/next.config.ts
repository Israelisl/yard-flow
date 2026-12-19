import type { NextConfig } from 'next';
import { montarCabecalhosSeguranca } from './src/lib/security-headers';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: montarCabecalhosSeguranca(process.env.NODE_ENV === 'production'),
      },
    ];
  },
};

export default nextConfig;
