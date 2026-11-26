import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { PoolClient } from "pg";
import { Actor, DomainError, ensure } from "../domain/model";
import { one, pool, rows, transaction } from "./db";
const scrypt = promisify(scryptCallback);
export const cookieName = "permitdesk_session";
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt:${salt}:${hash.toString("hex")}`;
}
export async function checkPassword(
  password: string,
  encoded: string,
): Promise<boolean> {
  const [algorithm, salt, expected] = encoded.split(":");
  if (algorithm !== "scrypt" || !salt || !expected) return false;
  const actual = (await scrypt(password, salt, 64)) as Buffer;
  const buffer = Buffer.from(expected, "hex");
  return actual.length === buffer.length && timingSafeEqual(actual, buffer);
}
export function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
export async function loadActor(
  id: string,
  client?: PoolClient,
): Promise<Actor | undefined> {
  const actor = await one<Omit<Actor, "areaIds">>(
    "SELECT id,name,email,role,active FROM users WHERE id=$1",
    [id],
    client,
  );
  if (!actor) return undefined;
  return {
    ...actor,
    areaIds: (
      await rows<{ areaId: string }>(
        "SELECT area_id FROM user_areas WHERE user_id=$1",
        [id],
        client,
      )
    ).map((a) => a.areaId),
  };
}
export async function actorForToken(
  token: string | undefined,
): Promise<Actor | undefined> {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return undefined;
  const session = await one<{ userId: string }>(
    "SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>clock_timestamp()",
    [tokenHash(token)],
  );
  const actor = session ? await loadActor(session.userId) : undefined;
  return actor?.active ? actor : undefined;
}
export function readToken(request: Request) {
  return request.headers
    .get("cookie")
    ?.split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1);
}
export async function requireActor(request: Request): Promise<Actor> {
  const actor = await actorForToken(readToken(request));
  ensure(actor, "UNAUTHENTICATED", "Sign in to continue", 401);
  return actor;
}
export async function login(
  email: string,
  password: string,
): Promise<{ token: string; actor: Actor }> {
  const normalized = email.toLowerCase().trim();
  const result = await transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `login:${normalized}`,
    ]);
    const count = await one<{ count: string }>(
      "SELECT count(*) FROM login_attempts WHERE email=$1 AND attempted_at>clock_timestamp()-interval '15 minutes'",
      [normalized],
      client,
    );
    if (Number(count?.count) >= 8)
      return {
        error: new DomainError(
          "RATE_LIMITED",
          "Too many sign-in attempts. Try again in 15 minutes.",
          429,
        ),
      };
    await client.query("INSERT INTO login_attempts(email) VALUES($1)", [
      normalized,
    ]);
    const user = await one<{
      id: string;
      passwordHash: string;
      active: boolean;
    }>(
      "SELECT id,password_hash,active FROM users WHERE email=$1",
      [normalized],
      client,
    );
    const matches = await checkPassword(
      password,
      user?.passwordHash ??
        `scrypt:00000000000000000000000000000000:${"00".repeat(64)}`,
    );
    if (!user || !user.active || !matches)
      return {
        error: new DomainError(
          "INVALID_LOGIN",
          "Email or password is incorrect",
          401,
        ),
      };
    const token = randomBytes(32).toString("hex");
    await client.query(
      "INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,clock_timestamp()+interval '12 hours')",
      [tokenHash(token), user.id],
    );
    await client.query("DELETE FROM login_attempts WHERE email=$1", [
      normalized,
    ]);
    const actor = await loadActor(user.id, client);
    return { token, actor: actor! };
  });
  if ("error" in result) throw result.error;
  return result;
}
export async function logout(token: string | undefined) {
  if (token)
    await pool().query("DELETE FROM sessions WHERE token_hash=$1", [
      tokenHash(token),
    ]);
}
