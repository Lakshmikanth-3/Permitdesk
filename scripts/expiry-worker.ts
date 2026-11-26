import { config } from "dotenv";
import { pathToFileURL } from "node:url";
import { expireDue, pool } from "../src/server/db";
config({ path: ".env.local", quiet: true });
export function startExpiryWorker(intervalMs = 15000) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const count = await expireDue();
      if (count) console.log(`Expired ${count} permit(s)`);
    } catch (error) {
      console.error(
        "Expiry worker failed:",
        error instanceof Error ? error.message : "Unknown database error",
      );
    } finally {
      running = false;
    }
  };
  void tick();
  const timer = setInterval(() => void tick(), intervalMs);
  return () => clearInterval(timer);
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const stop = startExpiryWorker();
  console.log("PermitDesk expiry worker running every 15 seconds");
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.on(signal, () => {
      stop();
      void pool()
        .end()
        .then(() => process.exit(0));
    });
}
