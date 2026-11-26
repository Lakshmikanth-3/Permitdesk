import { Pool, PoolClient, QueryResultRow } from "pg";

const globals = globalThis as unknown as { permitPool?: Pool };
export function pool(): Pool {
  if (!globals.permitPool) {
    if (!process.env.DATABASE_URL)
      throw new Error(
        "DATABASE_URL is not configured. Run npm run demo locally or configure hosted PostgreSQL.",
      );
    const schema = process.env.PG_SCHEMA;
    if (schema && !/^[a-z0-9_]+$/.test(schema))
      throw new Error("Invalid database schema");
    globals.permitPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 15000,
      ...(schema ? { options: `-c search_path=${schema},public` } : {}),
    });
    globals.permitPool.on("error", (error) =>
      console.error("PostgreSQL pool connection error:", error.message),
    );
  }
  return globals.permitPool;
}
export function camelRow<T>(row: QueryResultRow): T {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()),
      value instanceof Date ? value.toISOString() : value,
    ]),
  ) as T;
}
export async function rows<T>(
  sql: string,
  values: unknown[] = [],
  client?: PoolClient,
): Promise<T[]> {
  const result = await (client ?? pool()).query(sql, values);
  return result.rows.map((row) => camelRow<T>(row));
}
export async function one<T>(
  sql: string,
  values: unknown[] = [],
  client?: PoolClient,
): Promise<T | undefined> {
  return (await rows<T>(sql, values, client))[0];
}
export async function transaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
export async function setActor(
  client: PoolClient,
  actorId: string | null,
  comment = "",
) {
  await client.query(
    "SELECT set_config('app.actor_id',$1,true),set_config('app.comment',$2,true)",
    [actorId ?? "", comment],
  );
}
export async function databaseNow(client?: PoolClient): Promise<Date> {
  const result = await (client ?? pool()).query(
    "SELECT clock_timestamp() AS now",
  );
  return new Date(result.rows[0].now);
}
export async function expireDue(): Promise<number> {
  const result = await pool().query("SELECT expire_due_permits() AS count");
  return result.rows[0].count;
}
