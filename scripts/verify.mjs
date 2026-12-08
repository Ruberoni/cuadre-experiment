import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Client } = require("../apps/api/node_modules/pg");

const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgres://cuadre:cuadre@localhost:5433/cuadre_e2e";
const API_PORT = process.env.VERIFY_API_PORT ?? "3000";
const API_URL = `http://localhost:${API_PORT}`;
const WEB_URL = "http://localhost:5173";
const IS_WIN = process.platform === "win32";
const PNPM_CMD = IS_WIN ? "pnpm.cmd" : "pnpm";

function runSync(cmd, args, env = {}) {
  const result = spawnSync(cmd, args, {
    stdio: "inherit",
    shell: IS_WIN,
    env: { ...process.env, ...env },
  });
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${cmd} ${args.join(" ")}`);
  }
}

async function waitForPostgres(adminUrl, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const client = new Client({ connectionString: adminUrl });
    try {
      await client.connect();
      await client.query("SELECT 1");
      await client.end();
      return;
    } catch {
      try {
        await client.end();
      } catch {
        // ignore
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error("Timed out waiting for PostgreSQL");
}

async function resetE2eDatabase(databaseUrl) {
  const parsed = new URL(databaseUrl);
  const dbName = parsed.pathname.replace(/^\//, "");
  const adminUrl = new URL(databaseUrl);
  adminUrl.pathname = "/postgres";

  await waitForPostgres(adminUrl.toString());

  const client = new Client({ connectionString: adminUrl.toString() });
  await client.connect();
  try {
    await client.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
      [dbName],
    );
    const safeName = dbName.replaceAll('"', '""');
    await client.query(`DROP DATABASE IF EXISTS "${safeName}"`);
    await client.query(`CREATE DATABASE "${safeName}"`);
  } finally {
    await client.end();
  }
}

async function waitForHttp(url, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (IS_WIN && child.pid) {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    child.kill("SIGTERM");
  }
}

async function main() {
  console.log("[verify] 1/5 Resetting fresh cuadre_e2e database...");
  try {
    await resetE2eDatabase(E2E_DATABASE_URL);
  } catch (err) {
    if (!process.env.CI) {
      console.log("[verify] Starting PostgreSQL via docker compose...");
      runSync("docker", ["compose", "up", "-d", "postgres"]);
      await resetE2eDatabase(E2E_DATABASE_URL);
    } else {
      throw err;
    }
  }

  const dbEnv = {
    DATABASE_URL: E2E_DATABASE_URL,
    BETTER_AUTH_URL: API_URL,
    WEB_ORIGIN: WEB_URL,
    API_PORT,
    VITE_API_URL: API_URL,
  };

  console.log("[verify] 2/5 Running migrations on cuadre_e2e...");
  runSync(PNPM_CMD, ["--filter", "@cuadre/api", "db:migrate"], dbEnv);

  console.log("[verify] 3/5 Seeding cuadre_e2e...");
  runSync(PNPM_CMD, ["--filter", "@cuadre/api", "db:seed"], dbEnv);

  console.log("[verify] 4/5 Booting API and Web servers...");
  const apiProc = spawn(PNPM_CMD, ["--filter", "@cuadre/api", "start"], {
    stdio: "inherit",
    shell: IS_WIN,
    env: { ...process.env, ...dbEnv },
  });

  const webProc = spawn(PNPM_CMD, ["--filter", "@cuadre/web", "dev"], {
    stdio: "inherit",
    shell: IS_WIN,
    env: { ...process.env, ...dbEnv },
  });

  try {
    await waitForHttp(`${API_URL}/api/health`);
    await waitForHttp(WEB_URL);

    console.log("[verify] 5/5 Running Playwright E2E suite (retries: 0)...");
    runSync(PNPM_CMD, ["--filter", "@cuadre/web", "test:e2e"], {
      E2E_BASE_URL: WEB_URL,
    });
    console.log("[verify] All checks passed!");
  } finally {
    killTree(webProc);
    killTree(apiProc);
  }
}

main().catch((error) => {
  console.error("[verify] Failed:", error);
  process.exit(1);
});
