import {
  STABILIZATION_MAX_WAIT_MS,
  STABILIZATION_POLL_MS,
  STABILIZATION_QUIET_MS,
} from "./config.mjs";

// Executado no contexto da página, antes de qualquer outro script (via
// page.addInitScript), para capturar FCP/LCP/long tasks nativamente.
export function installPerformanceObservers() {
  window.__bench = { fcp: null, lcp: null, longtasks: [] };

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === "first-contentful-paint") {
          window.__bench.fcp = entry.startTime;
        }
      }
    }).observe({ type: "paint", buffered: true });
  } catch {
    // navegador sem suporte a paint timing
  }

  try {
    new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) window.__bench.lcp = last.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
  } catch {
    // navegador sem suporte a LCP
  }

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        window.__bench.longtasks.push({
          start: entry.startTime,
          duration: entry.duration,
        });
      }
    }).observe({ type: "longtask", buffered: true });
  } catch {
    // navegador sem suporte a longtask
  }
}

// Espera o sinal de prontidão (todos os canvases p5.js chamaram setup())
// definido pelos componentes das 3 apps: window.__p5BenchReady = true.
export async function waitForCanvasesReady(page, timeoutMs) {
  await page.waitForFunction(() => window.__p5BenchReady === true, {
    timeout: timeoutMs,
  });
}

// Aproxima a "estabilização da thread principal": espera até não surgirem
// novas long tasks por STABILIZATION_QUIET_MS, com teto de
// STABILIZATION_MAX_WAIT_MS.
export async function waitForMainThreadStabilization(page) {
  const start = Date.now();
  let lastCount = -1;
  let lastChangeAt = Date.now();

  while (Date.now() - start < STABILIZATION_MAX_WAIT_MS) {
    const count = await page.evaluate(() => window.__bench.longtasks.length);
    if (count !== lastCount) {
      lastCount = count;
      lastChangeAt = Date.now();
    } else if (Date.now() - lastChangeAt >= STABILIZATION_QUIET_MS) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, STABILIZATION_POLL_MS));
  }
}

// TBT: soma de (duração - 50ms) de toda long task que começa no ou depois
// do FCP, até a estabilização da thread principal.
export function computeTotalBlockingTime(bench) {
  if (bench.fcp == null) return 0;
  return bench.longtasks
    .filter((task) => task.start >= bench.fcp)
    .reduce((sum, task) => sum + Math.max(0, task.duration - 50), 0);
}

// Usa request.sizes() (via CDP) em vez do header content-length: alguns
// servidores (ex. `next start`) comprimem JS estático com
// Transfer-Encoding: chunked e omitem content-length, o que zeraria a
// métrica. sizes().responseBodySize reflete o tamanho real (codificado)
// transferido pela rede, funcionando de forma uniforme nas 3 apps.
export function createScriptByteCounter(page) {
  let bytes = 0;
  const pending = [];

  page.on("response", (response) => {
    const url = response.url();
    if (!url.split("?")[0].endsWith(".js")) return;
    pending.push(
      response
        .request()
        .sizes()
        .then((sizes) => {
          bytes += sizes.responseBodySize;
        })
        .catch(() => {
          // request abortada/falhou: ignora no total
        }),
    );
  });

  return async () => {
    await Promise.all(pending);
    return bytes;
  };
}
