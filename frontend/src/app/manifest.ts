import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Yard Flow — Controle de Caçambas',
    short_name: 'Yard Flow',
    description: 'Controle operacional de caçambas, balança e subcontratadas.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f5f4f0',
    theme_color: '#b83b0a',
  };
}
