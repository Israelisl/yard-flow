import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Yard Flow: controle de caçambas',
    short_name: 'Yard Flow',
    description: 'Controle operacional de caçambas, balança e subcontratadas.',
    lang: 'pt-BR',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    background_color: '#f4f2ec',
    theme_color: '#f4f2ec',
    icons: [
      { src: '/icones/app-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icones/app-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icones/app-512-mascara.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
