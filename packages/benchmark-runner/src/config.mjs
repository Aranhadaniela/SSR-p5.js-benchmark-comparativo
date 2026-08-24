import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(here, "..", "..", "..");

// Cada app roda em modo produção (build + start) em uma porta fixa própria,
// para que as três possam, se necessário, coexistir durante a coleta.
export const APPS = [
  {
    id: "nextjs",
    label: "Next.js (React)",
    dir: path.join(REPO_ROOT, "apps/nextjs-app"),
    buildCmd: ["npm", ["run", "build"]],
    startCmd: (port) => ["npm", ["run", "start", "--", "-p", String(port)]],
    port: 4101,
  },
  {
    id: "nuxt",
    label: "Nuxt (Vue)",
    dir: path.join(REPO_ROOT, "apps/nuxt-app"),
    buildCmd: ["npm", ["run", "build"]],
    startCmd: () => ["node", [".output/server/index.mjs"]],
    port: 4102,
  },
  {
    id: "angular",
    label: "Angular",
    dir: path.join(REPO_ROOT, "apps/angular-app"),
    buildCmd: ["npm", ["run", "build"]],
    startCmd: () => ["node", ["dist/angular-app/server/server.mjs"]],
    port: 4103,
  },
];

// Perfis de rede/CPU aplicados via CDP antes de cada navegação.
// Upload não é especificado no enunciado; assume-se metade do download,
// convenção comum em presets de throttling (ex.: Lighthouse).
export const NETWORK_PROFILES = [
  {
    id: "broadband",
    label: "Broadband",
    cpuThrottlingRate: 1,
    downloadMbps: 100,
    uploadMbps: 50,
    latencyMs: 5,
  },
  {
    id: "4g",
    label: "4G LTE",
    cpuThrottlingRate: 4,
    downloadMbps: 20,
    uploadMbps: 10,
    latencyMs: 40,
  },
  {
    id: "3g-slow",
    label: "3G Lenta",
    cpuThrottlingRate: 4,
    downloadMbps: 1.6,
    uploadMbps: 0.75,
    latencyMs: 200,
  },
];

export const CANVAS_COUNTS = [1, 5, 10, 15, 20];

export const DEFAULT_WARMUP_RUNS = 5;
export const DEFAULT_SAMPLE_RUNS = 100;

// Tempo máximo esperando o sinal de prontidão (todos os canvases p5.js
// executaram setup()) e o período de "silêncio" de long tasks usado para
// aproximar a estabilização da thread principal (fim da janela de TBT).
export const READY_TIMEOUT_MS = 30_000;
export const STABILIZATION_QUIET_MS = 500;
export const STABILIZATION_POLL_MS = 100;
export const STABILIZATION_MAX_WAIT_MS = 10_000;

export function mbpsToBytesPerSecond(mbps) {
  return (mbps * 1000 * 1000) / 8;
}
