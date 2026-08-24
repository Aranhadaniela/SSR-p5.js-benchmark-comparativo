# SSR + p5.js — benchmark comparativo (React, Vue, Angular)

Três aplicações equivalentes, cada uma com Server-Side Rendering (SSR) real
por requisição, renderizando o **mesmo** sketch generativo em p5.js (flow
field com ruído Perlin, seed fixa, 800 partículas, canvas 800×600). O
objetivo é comparar o impacto de cada stack SSR no carregamento e
inicialização de um asset generativo client-only.

| App           | Framework          | Servidor SSR                  | Porta padrão |
|---------------|---------------------|--------------------------------|--------------|
| `react-app`   | Next.js (App Router) | `next start` (Node)           | 3000         |
| `vue-app`     | Nuxt 4               | Nitro (`node-server` preset)   | 3000         |
| `angular-app` | Angular + `@angular/ssr` | Express (`server.mjs`)    | 4000         |

## Por que p5.js precisa de tratamento especial

p5.js depende de `window`/`document`/`canvas`, que não existem no servidor.
Por isso, em nenhuma das três apps o sketch é desenhado durante o SSR — o
HTML inicial contém apenas o contêiner `#sketch-host` vazio. O p5.js é
importado dinamicamente (`import('p5')`) e instanciado somente depois que o
componente monta no navegador:

- **React**: `useEffect` no client component `app/P5Sketch.tsx`.
- **Vue**: `onMounted` no componente `app/components/P5Sketch.vue` (nunca
  roda no servidor, então não precisa de `<ClientOnly>`).
- **Angular**: `ngAfterViewInit` + `isPlatformBrowser` em
  `src/app/p5-sketch/p5-sketch.ts`.

Cada app expõe um painel de métricas abaixo do canvas com:

- **Mount no cliente** — `performance.now()` no instante em que o
  componente monta (proxy para o tempo de hidratação desde a navegação).
- **Init do sketch p5.js** — tempo entre o `import('p5')` resolver e o
  `setup()` do sketch terminar (custo real de inicializar o asset
  generativo).

O código do sketch é idêntico nas três apps (mesma seed, mesmos parâmetros)
— veja `shared/sketch-spec.md`.

## Rodando cada app em modo SSR de produção

```bash
# React (Next.js)
cd react-app
npm run build
npm run start          # http://localhost:3000

# Vue (Nuxt)
cd vue-app
npm run build
node .output/server/index.mjs   # http://localhost:3000

# Angular
cd angular-app
npm run build
node dist/angular-app/server/server.mjs   # http://localhost:4000
```

Para comparar, abra cada URL, veja o HTML servido pelo servidor (View
Source mostra `#sketch-host` vazio — prova do SSR) e compare os valores no
painel de métricas depois que o canvas aparece.

## Notas de ambiente

- **Angular**: o cache de build baseado em SQLite (`@angular/build`) causou
  erros de compilação (`"contents" must be a string or a Uint8Array`) neste
  ambiente; foi desabilitado via `cli.cache.enabled: false` em
  `angular.json`. A rota raiz foi trocada de `RenderMode.Prerender` para
  `RenderMode.Server` em `app.routes.server.ts` para garantir SSR por
  requisição (equivalente ao `force-dynamic` do Next e ao SSR padrão do
  Nuxt). `security.allowedHosts` precisou incluir `"localhost"`.
- **Next.js**: a rota raiz usa `export const dynamic = "force-dynamic"` em
  `app/page.tsx` para evitar a otimização estática automática do App
  Router (que geraria a página em build time, não por requisição).
- **Nuxt**: `npm install` sofreu um bug conhecido do npm/Arborist
  (`Cannot read properties of null (reading 'edgesOut')`) ao resolver peer
  dependencies opcionais do Nuxt 4; contornado com
  `npm install --legacy-peer-deps`.
