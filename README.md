# SSR + p5.js — benchmark comparativo (Next.js, Nuxt, Angular)

Monorepo com três aplicações equivalentes (mesmo workload gráfico em
p5.js), cada uma com Server-Side Rendering real por requisição, e um
runner Playwright + CDP que mede o impacto de cada stack SSR no
carregamento de assets generativos client-only.

## Estrutura

```
apps/
  nextjs-app/    Next.js (App Router) + React 19
  nuxt-app/      Nuxt 4 + Vue 3
  angular-app/   Angular 22 + @angular/ssr
packages/
  benchmark-runner/   Orquestrador Playwright + CDP (build/start/coleta/CSV)
```

Gerenciado com **npm workspaces** (`package.json` na raiz, `.npmrc` com
`legacy-peer-deps=true` — necessário por um bug conhecido do
npm/Arborist ao resolver peer deps opcionais do Nuxt 4).

## Hardware e versões usadas nesta coleta

| | |
|---|---|
| CPU | Intel Core i7-4790 @ 3.60GHz (4 núcleos / 8 threads) |
| Memória | 16 GB |
| SO | Linux Mint 20.2 (kernel 5.4.0-216-generic) |
| Node.js | v22.23.2 |
| npm | 10.9.8 |
| Next.js / React | 16.3.2 / 19.2.8 |
| Nuxt / Vue | 4.5.2 / 3.5.41 |
| Angular / @angular/ssr | 22.1.x |
| p5.js | 2.3.x |
| Playwright | 1.62.1 |

As versões dos frameworks são as mais recentes disponíveis no momento da
implementação (mais novas que as sugeridas originalmente — Next 14/15,
Nuxt 3, Angular 18 — decisão deliberada para evitar reintroduzir bugs de
ambiente já contornados nas versões atuais; ver notas abaixo).

## O workload gráfico (p5.js)

Todas as três apps renderizam o mesmo sketch: um círculo animado em um
espaço de 200×200px, com movimento imperativo idêntico em `draw()`
(mesma velocidade/posição inicial), para gerar carga de CPU equivalente
por canvas. A quantidade de canvases é controlada por query string:
`/?canvasCount=N` (a matriz de teste usa 1, 5, 10, 15, 20).

Como p5.js depende de `window`/`document`, a instanciação é sempre
adiada para depois da montagem no cliente, usando o padrão idiomático de
cada framework:

- **Next.js**: `dynamic(() => import('./P5CanvasGrid'), { ssr: false })`
  (`apps/nextjs-app/app/components/P5CanvasGridLoader.tsx`).
- **Nuxt**: componente com sufixo `.client.vue`
  (`apps/nuxt-app/app/components/P5CanvasGrid.client.vue`), renderizado
  apenas no navegador por convenção do Nuxt.
- **Angular**: `afterNextRender()` no construtor do componente — só
  executa no navegador, é no-op durante SSR
  (`apps/angular-app/src/app/p5-canvas-grid/p5-canvas-grid.ts`).

Cada componente de grade seta `window.__p5BenchReady = true` assim que
todas as N instâncias de p5.js executaram `setup()` — sinal usado pelo
benchmark runner para saber quando começar a medir estabilização/TBT.

## Rodando cada app manualmente (SSR de produção)

```bash
# Next.js — http://localhost:3000
cd apps/nextjs-app && npm run build && npm run start

# Nuxt — http://localhost:3000
cd apps/nuxt-app && npm run build && node .output/server/index.mjs

# Angular — http://localhost:4000
cd apps/angular-app && npm run build && node dist/angular-app/server/server.mjs
```

Teste com `?canvasCount=N`, ex.: `http://localhost:3000/?canvasCount=10`.

## Rodando o benchmark

```bash
npm install
npx playwright install chromium   # uma vez

# smoke test rápido (todos os apps x todos os perfis, canvasCount=1,
# 1 warm-up + 1 amostra por cenário — valida a pipeline inteira)
npm run bench:smoke --workspace packages/benchmark-runner

# corrida completa da metodologia: 3 apps x 3 perfis x 5 contagens de
# canvas x (5 warm-up + 100 amostras) = 4.500 amostras válidas
npm run bench --workspace packages/benchmark-runner
```

Detalhes completos (perfis de rede/CPU, como cada métrica é coletada,
schema do CSV, flags de customização) em
[`packages/benchmark-runner/README.md`](packages/benchmark-runner/README.md).

A corrida completa não foi disparada nesta máquina por padrão — só o
smoke test foi validado — porque 4.500 navegações com build de produção e
throttling de 3G lenta podem levar várias horas em hardware modesto.
Rode `npm run bench --workspace packages/benchmark-runner` em background
quando estiver pronta para a coleta real.

## Notas de ambiente (bugs contornados)

- **Angular**: o cache de build baseado em SQLite (`@angular/build`)
  causava erros de compilação (`"contents" must be a string or a
  Uint8Array`) neste ambiente — desabilitado via `cli.cache.enabled:
  false` em `angular.json`. A rota raiz usa `RenderMode.Server` (não
  `Prerender`) para SSR por requisição. `security.allowedHosts` precisou
  incluir `"localhost"`. `ngOnDestroy` roda também no servidor ao
  destruir a instância SSR por requisição — qualquer acesso a `window`
  ali precisa de guarda `typeof window !== 'undefined'` (bug real
  encontrado e corrigido durante a validação).
- **Next.js**: a rota raiz usa `export const dynamic = "force-dynamic"`
  para evitar a otimização estática automática do App Router (que
  geraria a página em build time, não por requisição).
- **Nuxt**: `npm install` na raiz sofre o bug conhecido do
  npm/Arborist (`Cannot read properties of null (reading 'edgesOut')`)
  ao resolver peer deps opcionais do Nuxt 4 — contornado com
  `legacy-peer-deps=true` no `.npmrc` raiz. `useRoute()` não funciona
  dentro do componente `.client.vue` neste template mínimo (sem
  `pages/`) — o componente lê `window.location.search` diretamente em
  vez de depender do Vue Router.
- **Métrica de bytes de JS**: o `next start` comprime assets estáticos
  com `Transfer-Encoding: chunked`, omitindo o header `content-length` —
  medir por esse header zerava a métrica só para o Next.js. O runner usa
  `request.sizes().responseBodySize` (via CDP), que reflete o tamanho
  real transferido e funciona de forma uniforme nas 3 apps.
