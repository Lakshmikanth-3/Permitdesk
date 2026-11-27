import { readFile } from "node:fs/promises";
import { migrate } from "./migrate";
import { seed } from "./seed";
import { pool } from "../src/server/db";

async function main() {
  if (process.env.VERCEL !== "1")
    throw new Error(
      "Hosted preparation must run inside the linked Vercel build",
    );
  const connection =
    process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (
    !connection ||
    ["localhost", "127.0.0.1", "::1"].includes(new URL(connection).hostname)
  )
    throw new Error("Configure the dedicated hosted PostgreSQL database first");
  // Session-level seed locks need a direct connection, not a transaction pooler.
  process.env.DATABASE_URL = connection;
  await migrate();
  // Explicit build-only opt-ins. Ordinary deployments never revive demo data.
  if (process.env.ALLOW_DEMO_SEED === "true") await seed();
  if (process.env.INSTALL_EXPIRY_CRON === "true") {
    await pool().query(await readFile("db/ops/enable_expiry_cron.sql", "utf8"));
    console.log(
      "Installed the database expiry schedule; verify a real run after deployment.",
    );
  }
}
main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => pool().end());
