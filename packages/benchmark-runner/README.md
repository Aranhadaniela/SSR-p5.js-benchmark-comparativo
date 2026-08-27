# benchmark-runner

Orquestrador Playwright + CDP que builda e sobe cada app em modo produção,
aplica perfis de rede/CPU via Chrome DevTools Protocol, navega a frio N
vezes por cenário e coleta FCP, LCP, TBT e bytes de JS transferidos,
exportando tudo em `results/*.csv`.

## Uso

```bash
# a partir da raiz do monorepo
npm install
npx playwright install chromium   # uma vez, baixa o binário do Chromium

# smoke test rápido: todos os apps x todos os perfis, canvasCount=1,
# 1 warm-up + 1 amostra por cenário (9 cenários, 18 navegações)
npm run bench:smoke --workspace packages/benchmark-runner

# corrida completa da metodologia: 3 apps x 3 perfis x 5 contagens de
# canvas x (5 warm-up + 100 amostras) = 4.500 amostras válidas
npm run bench --workspace packages/benchmark-runner
```

Flags do `src/run.mjs` (todas opcionais):

| Flag | Efeito |
|---|---|
| `--smoke` | matriz reduzida (ver acima), ignora as demais flags de matriz |
| `--apps=nextjs,nuxt` | restringe os apps testados (ids: `nextjs`, `nuxt`, `angular`) |
| `--profiles=broadband,4g` | restringe os perfis (ids: `broadband`, `4g`, `3g-slow`) |
| `--canvas-counts=1,5,10` | restringe as contagens de canvas |
| `--samples=20` | amostras válidas por cenário (padrão 100) |
| `--warmup=2` | navegações de aquecimento descartadas por cenário (padrão 5) |
| `--out=results/meu-arquivo.csv` | caminho de saída |
| `--skip-build` | pula `npm run build` de cada app (usa o build já existente em `dist/`/`.output/`/`.next/`) |
| `--resume` | lê o CSV de saída já existente, conta amostras válidas por cenário e pula os que já têm `--samples` completas |

A corrida completa (4.500 navegações, 3 builds de produção, throttling de
3G lenta) pode levar várias horas em hardware modesto — rode em background
e acompanhe `results/results.csv` crescendo.

## Parando e retomando

Para parar de forma limpa (fecha o navegador e derruba o servidor do app
em execução, sem deixar processo órfão na porta): `Ctrl+C` no terminal, ou
de outro terminal:

```bash
pkill -INT -f "src/run.mjs"
```

Os resultados gravados até aquele ponto continuam válidos no CSV. Para
retomar de onde parou, sem duplicar nem redigitar a matriz:

```bash
npm run bench --workspace packages/benchmark-runner -- --resume
```

Se por algum motivo o processo morrer sem receber o sinal (queda de
energia, PC desligado no tapa, sessão encerrada) e ficar algum servidor
de app pendurado numa porta, libere manualmente antes de retomar:

```bash
for p in 4101 4102 4103; do fuser -k $p/tcp 2>/dev/null; done
```

## Como cada métrica é obtida

- **FCP / LCP**: `PerformanceObserver` nativo do navegador, injetado via
  `page.addInitScript` antes de qualquer script da página (`src/metrics.mjs`).
- **TBT**: soma de `duração − 50ms` de toda `longtask` que começa no ou
  depois do FCP, até a "estabilização da thread principal" — aproximada
  como um período de 500ms sem novas long tasks (teto de 10s de espera).
  Essa aproximação é uma simplificação documentada; ajuste
  `STABILIZATION_QUIET_MS`/`STABILIZATION_MAX_WAIT_MS` em `src/config.mjs`
  se o critério da metodologia for outro.
- **ScriptBytes**: soma de `request.sizes().responseBodySize` (via CDP,
  bytes reais transferidos já codificados/comprimidos) de toda resposta
  cujo caminho termina em `.js`. Não usa o header `content-length` porque
  `next start` comprime assets com `Transfer-Encoding: chunked` e omite
  esse header, o que zeraria a métrica só para o Next.js.
- **Navegação "a frio"**: cada amostra usa um `BrowserContext` novo
  (equivalente a limpar cookies e cache — mais rígido que
  `context.clearCookies()`, já que descarta qualquer cache do V8/Chromium
  daquele contexto) e é destruído logo após a coleta.
- **Sinal de prontidão**: os componentes de grade de canvas das 3 apps
  (`P5CanvasGrid`) setam `window.__p5BenchReady = true` assim que todas as
  N instâncias de p5.js executaram `setup()`. O runner espera esse sinal
  antes de medir TBT/estabilização.

## Perfis de rede/CPU (CDP)

| Perfil | CPU | Download | Upload | Latência |
|---|---|---|---|---|
| Broadband | 1x (sem limite) | 100 Mbps | 50 Mbps | 5 ms |
| 4G LTE | 4x slowdown | 20 Mbps | 10 Mbps | 40 ms |
| 3G Lenta | 4x slowdown | 1.6 Mbps | 0.75 Mbps | 200 ms |

O enunciado da metodologia não especificou upload; assumiu-se metade do
download, convenção comum em presets de throttling (ex.: Lighthouse). Ajuste
em `src/config.mjs` (`NETWORK_PROFILES`) se os valores da pesquisa forem
outros.

## Colunas do CSV

`timestamp, framework, network_profile, cpu_throttling_rate, canvas_count, sample_type, sample_index, fcp_ms, lcp_ms, tbt_ms, js_bytes, longtask_count, navigation_ms, error`

O enunciado não detalhou o schema exato do CSV — este é o conjunto mínimo
para reconstruir a matriz completa (framework × perfil × canvasCount ×
amostra) e gerar os gráficos/discussão. Amostras de warm-up não são
gravadas no CSV (são descartadas por design).

`error` fica vazio nas amostras válidas. Uma navegação que falhe (ex.:
timeout esporádico) é tentada uma segunda vez automaticamente; se ainda
assim falhar, a linha é gravada com a mensagem de erro e o restante dos
campos de métrica em branco, e o runner segue para a próxima amostra em
vez de derrubar a corrida inteira — filtre `error != ""` antes de
analisar os dados.
