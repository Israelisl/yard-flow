import type { NextConfig } from 'next';
import { montarCabecalhosSeguranca, montarCsp } from './src/lib/security-headers';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    const producao = process.env.NODE_ENV === 'production';
    const cspFixa = [{ key: 'Content-Security-Policy', value: montarCsp(producao) }];
    return [
      { source: '/:path*', headers: montarCabecalhosSeguranca(producao) },
      // só o que o matcher de src/proxy.ts deixa de fora: com duas CSPs o navegador aplica as duas
      { source: '/:pasta(api|_next/static|brand|images|icones)/:resto*', headers: cspFixa },
      { source: '/:arquivo(icon\\.svg|manifest\\.webmanifest)', headers: cspFixa },
    ];
  },
};

export default nextConfig;
