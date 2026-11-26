import EmbeddedPostgres from "embedded-postgres";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { spawn, ChildProcess } from "node:child_process";
import { parse } from "dotenv";
import { pool } from "../src/server/db";
import { migrate } from "./migrate";
import { seed } from "./seed";
import { startExpiryWorker } from "./expiry-worker";

async function exists(path: string) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}
async function main() {
  const localDir = join(process.cwd(), ".local");
  await mkdir(localDir, { recursive: true });
  const credentialsPath = join(localDir, "postgres-credentials.json");
  const credentials = (await exists(credentialsPath))
    ? (JSON.parse(await readFile(credentialsPath, "utf8")) as {
        password: string;
      })
    : { password: randomBytes(24).toString("hex") };
  if (!(await exists(credentialsPath)))
    await writeFile(credentialsPath, JSON.stringify(credentials), {
      mode: 0o600,
    });
  const base = `postgresql://permitdesk:${credentials.password}@127.0.0.1:55432/`;
  const envPath = join(process.cwd(), ".env.local");
  if (await exists(envPath)) {
    const existing = parse(await readFile(envPath, "utf8"));
    if (existing.DATABASE_URL && existing.DATABASE_URL !== `${base}permitdesk`)
      throw new Error(
        "Existing .env.local points to another database. Use npm run dev for that database, or preserve/rename it before running the local demo.",
      );
  }
  const pg = new EmbeddedPostgres({
    databaseDir: join(localDir, "postgres"),
    user: "permitdesk",
    password: credentials.password,
    port: 55432,
    persistent: true,
    authMethod: "scram-sha-256",
    autoRehydrateSymlinks: true,
    onLog: () => {},
    onError: (message: unknown) => console.error(String(message)),
  });
  if (!(await exists(join(localDir, "postgres", "PG_VERSION"))))
    await pg.initialise();
  await pg.start();
  console.log("Local PostgreSQL running on 127.0.0.1:55432");
  const admin = pg.getPgClient();
  await admin.connect();
  for (const name of ["permitdesk", "permitdesk_test"]) {
    const found = await admin.query(
      "SELECT 1 FROM pg_database WHERE datname=$1",
      [name],
    );
    if (!found.rowCount) await pg.createDatabase(name);
  }
  await admin.end();
  process.env.DATABASE_URL = `${base}permitdesk`;
  process.env.TEST_DATABASE_URL = `${base}permitdesk_test`;
  process.env.APP_URL = "http://127.0.0.1:3107";
  process.env.ALLOW_DEMO_SEED = "true";
  if (!(await exists(envPath)))
    await writeFile(
      envPath,
      `DATABASE_URL=${base}permitdesk\nTEST_DATABASE_URL=${base}permitdesk_test\nAPP_URL=http://127.0.0.1:3107\nALLOW_DEMO_SEED=true\nCRON_SECRET=${randomBytes(32).toString("hex")}\n`,
      { mode: 0o600 },
    );
  let child: ChildProcess | undefined;
  let stopWorker: (() => void) | undefined;
  let cleaning = false;
  const cleanup = async () => {
    if (cleaning) return;
    cleaning = true;
    stopWorker?.();
    child?.kill();
    await pool().end();
    await pg.stop();
  };
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.on(signal, () => {
      void cleanup().then(() => process.exit(0));
    });
  try {
    await migrate();
    await seed();
    stopWorker = startExpiryWorker();
    if (process.argv.includes("--db-only")) {
      console.log(
        "Database and expiry worker ready. Run npm run dev -- --port 3107 in another terminal.",
      );
      return;
    }
    child = spawn(
      process.execPath,
      [
        join(process.cwd(), "node_modules/next/dist/bin/next"),
        "dev",
        "--hostname",
        "127.0.0.1",
        "--port",
        "3107",
      ],
      { stdio: "inherit", windowsHide: true, env: process.env },
    );
    child.on("exit", (code) => {
      void cleanup().then(() => process.exit(code ?? 0));
    });
  } catch (error) {
    await cleanup();
    throw error;
  }
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
