import { spawn } from "node:child_process";

function run(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: "inherit" });
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(" ")} exited with code ${code}`));
    });
    child.on("error", reject);
  });
}

export async function buildApp(app) {
  const [cmd, args] = app.buildCmd;
  console.log(`[build] ${app.id}: ${cmd} ${args.join(" ")}`);
  await run(cmd, args, app.dir);
}

async function waitForReady(url, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (res.ok || res.status < 500) return;
    } catch {
      // servidor ainda não está de pé; tenta de novo
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timeout esperando ${url} ficar pronto`);
}

export async function startApp(app) {
  const [cmd, args] = app.startCmd(app.port);
  console.log(`[start] ${app.id}: ${cmd} ${args.join(" ")} (porta ${app.port})`);

  const child = spawn(cmd, args, {
    cwd: app.dir,
    env: { ...process.env, PORT: String(app.port) },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });

  child.stdout.on("data", (d) => process.stdout.write(`[${app.id}] ${d}`));
  child.stderr.on("data", (d) => process.stderr.write(`[${app.id}] ${d}`));

  const url = `http://localhost:${app.port}/`;
  await waitForReady(url, 30_000);
  console.log(`[ready] ${app.id} respondendo em ${url}`);

  return {
    url: `http://localhost:${app.port}`,
    stop() {
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {
        child.kill("SIGTERM");
      }
    },
  };
}
