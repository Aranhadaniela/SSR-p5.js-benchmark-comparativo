import path from "node:path";
import { existsSync } from "node:fs";
import { readFile, writeFile, unlink } from "node:fs/promises";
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
    resume: false,
  };
  for (const arg of argv) {
    if (arg === "--smoke") opts.smoke = true;
    else if (arg === "--skip-build") opts.skipBuild = true;
    else if (arg === "--resume") opts.resume = true;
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

// Corrida completa é longa e não supervisionada: uma navegação falha (ex.
// timeout esporádico sob 3G lenta com 20 canvases) não deve derrubar as
// outras milhares de amostras. Tenta uma vez, tenta de novo, e se ainda
// assim falhar, registra o erro e segue em frente.
async function runWithRetry(args, retries = 1) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await runOneNavigation(args);
    } catch (err) {
      lastErr = err;
      console.error(`\n  [erro] tentativa ${attempt + 1}/${retries + 1}: ${err.message}`);
    }
  }
  throw lastErr;
}

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// Trava simples baseada em arquivo: evita que duas execuções do runner
// escrevam no mesmo CSV ao mesmo tempo (foi exatamente isso que causou
// ~2.700 linhas duplicadas numa corrida anterior — alguma outra invocação
// rodou em paralelo/sem --resume enquanto esta já estava escrevendo).
async function acquireLock(outPath) {
  const lockPath = `${outPath}.lock`;
  if (existsSync(lockPath)) {
    const raw = (await readFile(lockPath, "utf8")).trim();
    const pid = Number(raw);
    if (Number.isInteger(pid) && isProcessAlive(pid)) {
      throw new Error(
        `Já existe uma corrida do benchmark em andamento (PID ${pid}) escrevendo em ${outPath}. ` +
          `Pare-a primeiro (Ctrl+C nela, ou 'pkill -INT -f "src/run.mjs"') antes de iniciar outra, ou apague ` +
          `${lockPath} se tiver certeza que não há processo ativo.`,
      );
    }
    console.log(`[lock] arquivo de lock órfão (PID ${pid} não está mais rodando) — removendo e continuando`);
  }
  await writeFile(lockPath, String(process.pid), "utf8");
  return lockPath;
}

async function releaseLock(lockPath) {
  try {
    await unlink(lockPath);
  } catch {
    // já removido ou nunca chegou a ser criado
  }
}

function scenarioKey(framework, profileId, canvasCount) {
  return `${framework}|${profileId}|${canvasCount}`;
}

// Lê um results.csv já existente e conta, por cenário
// (framework|perfil|canvasCount), quantas amostras VÁLIDAS (sample_type
// "sample" e sem erro) já foram gravadas — usado por --resume para pular
// cenários já completos após uma interrupção (queda de energia, PC
// desligado, etc.) sem duplicar trabalho já feito.
async function loadCompletedCounts(outPath) {
  const counts = new Map();
  if (!existsSync(outPath)) return counts;

  const content = await readFile(outPath, "utf8");
  const lines = content.split("\n").filter(Boolean);
  for (const line of lines.slice(1)) {
    const cols = line.split(",");
    const [, framework, profileId, , canvasCount, sampleType, , , , , , , , error] = cols;
    if (sampleType !== "sample" || error) continue;
    const key = scenarioKey(framework, profileId, canvasCount);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

// Referências ao estado ativo, usadas pelo handler de SIGINT/SIGTERM para
// desligar tudo de forma limpa (inclusive o servidor do app em execução,
// que roda destacado/detached e ficaria órfão na porta se o processo pai
// fosse morto sem cleanup).
let activeServer = null;
let activeBrowser = null;
let activeLockPath = null;
let shuttingDown = false;

async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n\n[${signal}] Parando o benchmark de forma limpa...`);
  try {
    activeServer?.stop();
    await activeBrowser?.close();
    if (activeLockPath) await releaseLock(activeLockPath);
  } finally {
    console.log("Parado. Resultados até aqui estão salvos no CSV.");
    console.log("Para retomar depois: node src/run.mjs --resume");
    process.exit(0);
  }
}

process.on("SIGINT", () => gracefulShutdown("SIGINT"));
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));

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

  const lockPath = await acquireLock(matrix.outPath);
  activeLockPath = lockPath;

  const completed = opts.resume ? await loadCompletedCounts(matrix.outPath) : new Map();
  if (opts.resume) {
    console.log(`Resume: ${completed.size} cenário(s) com amostras já gravadas em ${matrix.outPath}`);
  }

  const csv = await createCsvWriter(matrix.outPath);
  const browser = await chromium.launch();
  activeBrowser = browser;

  try {
    for (const app of matrix.apps) {
      let server;
      try {
        if (!opts.skipBuild) await buildApp(app);
        server = await startApp(app);
        activeServer = server;
      } catch (err) {
        console.error(`\n[app ${app.id} pulada: build/start falhou] ${err.message}`);
        continue;
      }

      try {
        for (const profile of matrix.profiles) {
          for (const canvasCount of matrix.canvasCounts) {
            const key = scenarioKey(app.id, profile.id, canvasCount);
            const already = completed.get(key) ?? 0;
            if (opts.resume && already >= matrix.samples) {
              console.log(
                `\n=== ${app.id} | ${profile.id} | canvasCount=${canvasCount} === já completo (${already}/${matrix.samples}), pulando`,
              );
              continue;
            }

            console.log(
              `\n=== ${app.id} | ${profile.id} | canvasCount=${canvasCount} ===` +
                (already > 0 ? ` (retomando: ${already}/${matrix.samples} já gravadas)` : ""),
            );

            for (let i = 0; i < matrix.warmup; i++) {
              process.stdout.write(`  warm-up ${i + 1}/${matrix.warmup}\r`);
              try {
                await runWithRetry({ browser, baseUrl: server.url, profile, canvasCount });
              } catch (err) {
                console.error(`\n  [warm-up ${i + 1} descartado após falha] ${err.message}`);
              }
            }
            console.log(`  warm-up concluído (${matrix.warmup})`);

            for (let i = already; i < matrix.samples; i++) {
              process.stdout.write(`  amostra ${i + 1}/${matrix.samples}\r`);
              let result;
              let error = "";
              try {
                result = await runWithRetry({ browser, baseUrl: server.url, profile, canvasCount });
              } catch (err) {
                error = err.message;
                result = { fcpMs: "", lcpMs: "", tbtMs: "", jsBytes: "", longtaskCount: "", navigationMs: "" };
              }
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
                error,
              });
            }
            console.log(`  amostras concluídas (${matrix.samples})`);
          }
        }
      } finally {
        server.stop();
        activeServer = null;
      }
    }
  } finally {
    activeBrowser = null;
    await browser.close();
    await csv.close();
    activeLockPath = null;
    await releaseLock(lockPath);
  }

  console.log("\nBenchmark concluído.");
}

// Só roda automaticamente quando executado diretamente (node src/run.mjs),
// nunca ao ser importado por outro módulo/script.
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
