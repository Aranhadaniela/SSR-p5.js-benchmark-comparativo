import path from "node:path";
import { chromium } from "playwright";
import {
  APPS,
  CANVAS_COUNTS,
  DEFAULT_SAMPLE_RUNS,
  DEFAULT_WARMUP_RUNS,
  NETWORK_PROFILES,
  READY_TIMEOUT_MS,
  REPO_ROOT,
  mbpsToBytesPerSecond,
} from "./config.mjs";
import { buildApp, startApp } from "./server-manager.mjs";
import {
  computeTotalBlockingTime,
  createScriptByteCounter,
  installPerformanceObservers,
  waitForCanvasesReady,
  waitForMainThreadStabilization,
} from "./metrics.mjs";
import { createCsvWriter } from "./csv.mjs";

function parseArgs(argv) {
  const opts = {
    smoke: false,
    apps: null,
    profiles: null,
    canvasCounts: null,
    samples: null,
    warmup: null,
    out: null,
    skipBuild: false,
  };
  for (const arg of argv) {
    if (arg === "--smoke") opts.smoke = true;
    else if (arg === "--skip-build") opts.skipBuild = true;
    else if (arg.startsWith("--apps=")) opts.apps = arg.slice(7).split(",");
    else if (arg.startsWith("--profiles=")) opts.profiles = arg.slice(11).split(",");
    else if (arg.startsWith("--canvas-counts="))
      opts.canvasCounts = arg.slice(16).split(",").map(Number);
    else if (arg.startsWith("--samples=")) opts.samples = Number(arg.slice(10));
    else if (arg.startsWith("--warmup=")) opts.warmup = Number(arg.slice(9));
    else if (arg.startsWith("--out=")) opts.out = arg.slice(6);
  }
  return opts;
}

function resolveMatrix(opts) {
  if (opts.smoke) {
    return {
      apps: APPS,
      profiles: NETWORK_PROFILES,
      canvasCounts: [1],
      samples: 1,
      warmup: 1,
      outPath: opts.out ?? path.join(REPO_ROOT, "packages/benchmark-runner/results/smoke.csv"),
    };
  }
  return {
    apps: opts.apps ? APPS.filter((a) => opts.apps.includes(a.id)) : APPS,
    profiles: opts.profiles
      ? NETWORK_PROFILES.filter((p) => opts.profiles.includes(p.id))
      : NETWORK_PROFILES,
    canvasCounts: opts.canvasCounts ?? CANVAS_COUNTS,
    samples: opts.samples ?? DEFAULT_SAMPLE_RUNS,
    warmup: opts.warmup ?? DEFAULT_WARMUP_RUNS,
    outPath: opts.out ?? path.join(REPO_ROOT, "packages/benchmark-runner/results/results.csv"),
  };
}

async function runOneNavigation({ browser, baseUrl, profile, canvasCount }) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const client = await context.newCDPSession(page);

  await client.send("Network.enable");
  await client.send("Emulation.setCPUThrottlingRate", { rate: profile.cpuThrottlingRate });
  await client.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: profile.latencyMs,
    downloadThroughput: mbpsToBytesPerSecond(profile.downloadMbps),
    uploadThroughput: mbpsToBytesPerSecond(profile.uploadMbps),
  });

  await page.addInitScript(installPerformanceObservers);
  const getJsBytes = createScriptByteCounter(page);

  const navStart = Date.now();
  try {
    await page.goto(`${baseUrl}/?canvasCount=${canvasCount}`, {
      waitUntil: "load",
      timeout: READY_TIMEOUT_MS,
    });
    await waitForCanvasesReady(page, READY_TIMEOUT_MS);
    await waitForMainThreadStabilization(page);
    const navigationMs = Date.now() - navStart;

    const bench = await page.evaluate(() => window.__bench);
    const tbtMs = computeTotalBlockingTime(bench);

    return {
      fcpMs: bench.fcp ?? "",
      lcpMs: bench.lcp ?? "",
      tbtMs,
      jsBytes: await getJsBytes(),
      longtaskCount: bench.longtasks.length,
      navigationMs,
    };
  } finally {
    await context.close();
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const matrix = resolveMatrix(opts);
  const totalScenarios = matrix.apps.length * matrix.profiles.length * matrix.canvasCounts.length;
  const totalRuns = totalScenarios * (matrix.warmup + matrix.samples);

  console.log(
    `Matriz: ${matrix.apps.length} apps x ${matrix.profiles.length} perfis x ` +
      `${matrix.canvasCounts.length} contagens de canvas = ${totalScenarios} cenários`,
  );
  console.log(
    `${matrix.warmup} warm-up + ${matrix.samples} amostras por cenário = ${totalRuns} navegações totais`,
  );
  console.log(`Saída: ${matrix.outPath}`);

  const csv = await createCsvWriter(matrix.outPath);
  const browser = await chromium.launch();

  try {
    for (const app of matrix.apps) {
      if (!opts.skipBuild) await buildApp(app);
      const server = await startApp(app);

      try {
        for (const profile of matrix.profiles) {
          for (const canvasCount of matrix.canvasCounts) {
            console.log(
              `\n=== ${app.id} | ${profile.id} | canvasCount=${canvasCount} ===`,
            );

            for (let i = 0; i < matrix.warmup; i++) {
              process.stdout.write(`  warm-up ${i + 1}/${matrix.warmup}\r`);
              await runOneNavigation({ browser, baseUrl: server.url, profile, canvasCount });
            }
            console.log(`  warm-up concluído (${matrix.warmup})`);

            for (let i = 0; i < matrix.samples; i++) {
              process.stdout.write(`  amostra ${i + 1}/${matrix.samples}\r`);
              const result = await runOneNavigation({
                browser,
                baseUrl: server.url,
                profile,
                canvasCount,
              });
              csv.writeRow({
                timestamp: new Date().toISOString(),
                framework: app.id,
                network_profile: profile.id,
                cpu_throttling_rate: profile.cpuThrottlingRate,
                canvas_count: canvasCount,
                sample_type: "sample",
                sample_index: i,
                fcp_ms: result.fcpMs,
                lcp_ms: result.lcpMs,
                tbt_ms: result.tbtMs,
                js_bytes: result.jsBytes,
                longtask_count: result.longtaskCount,
                navigation_ms: result.navigationMs,
              });
            }
            console.log(`  amostras concluídas (${matrix.samples})`);
          }
        }
      } finally {
        server.stop();
      }
    }
  } finally {
    await browser.close();
    await csv.close();
  }

  console.log("\nBenchmark concluído.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
