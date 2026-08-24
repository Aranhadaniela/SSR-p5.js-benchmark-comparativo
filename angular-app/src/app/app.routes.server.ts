import { RenderMode, ServerRoute } from '@angular/ssr';

// RenderMode.Server em vez de Prerender: queremos SSR por requisição
// (equivalente ao `force-dynamic` do Next.js e ao SSR padrão do Nuxt),
// não uma página estática gerada em build time.
export const serverRoutes: ServerRoute[] = [
  {
    path: '**',
    renderMode: RenderMode.Server
  }
];
