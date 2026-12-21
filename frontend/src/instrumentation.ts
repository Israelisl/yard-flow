import { resolverOrigemPublica } from './lib/csrf';

export function register() {
  if (process.env.NODE_ENV === 'production') {
    resolverOrigemPublica();
  }
}
