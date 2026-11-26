import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { cookieName, login, logout, readToken, requireActor } from "./auth";
import { adminData, saveArea, saveEquipment, saveUser } from "./admin";
import { expireDue, one } from "./db";
import { handler, json, jsonBody, sameOrigin } from "./http";
import {
  actOnPermit,
  amendPermit,
  catalog,
  createPermit,
  getPermit,
  listPermits,
} from "./permits";
import { DomainError, ensure } from "../domain/model";

export const dispatch = handler(async (request: Request) => {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, "");
  const method = request.method;
  if (path === "/api/health" && method === "GET") {
    await one("SELECT 1 FROM schema_migrations LIMIT 1");
    return json({ status: "ok", database: "postgresql" });
  }
  if (path === "/api/cron/expire" && method === "GET") {
    const configured = process.env.CRON_SECRET;
    ensure(
      configured && configured.length >= 32,
      "CRON_NOT_CONFIGURED",
      "Expiry endpoint is not configured",
      503,
    );
    const expected = Buffer.from(`Bearer ${configured}`);
    const provided = Buffer.from(request.headers.get("authorization") ?? "");
    ensure(
      expected.length === provided.length &&
        timingSafeEqual(expected, provided),
      "UNAUTHENTICATED",
      "Invalid scheduler credentials",
      401,
    );
    return json({ expired: await expireDue() });
  }
  if (["POST", "PATCH", "PUT", "DELETE"].includes(method)) sameOrigin(request);
  if (path === "/api/auth/login" && method === "POST") {
    const body = z
      .object({
        email: z.email().max(254),
        password: z.string().min(1).max(128),
      })
      .strict()
      .parse(await jsonBody(request));
    const result = await login(body.email, body.password);
    return json({ user: result.actor }, 200, {
      "Set-Cookie": `${cookieName}=${result.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200${process.env.NODE_ENV === "production" ? "; Secure" : ""}`,
    });
  }
  if (path === "/api/auth/logout" && method === "POST") {
    await logout(readToken(request));
    return json({ ok: true }, 200, {
      "Set-Cookie": `${cookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${process.env.NODE_ENV === "production" ? "; Secure" : ""}`,
    });
  }
  const actor = await requireActor(request);
  if (path === "/api/session" && method === "GET") return json({ user: actor });
  if (path === "/api/catalog" && method === "GET") return json(await catalog());
  if (path === "/api/permits") {
    if (method === "GET")
      return json(await listPermits(actor, url.searchParams));
    if (method === "POST")
      return json(await createPermit(actor, await jsonBody(request)), 201);
  }
  const permitMatch = path.match(/^\/api\/permits\/([^/]+)(\/actions)?$/);
  if (permitMatch) {
    const id = permitMatch[1];
    if (permitMatch[2] && method === "POST")
      return json(await actOnPermit(id, actor, await jsonBody(request)));
    if (!permitMatch[2] && method === "GET")
      return json(await getPermit(id, actor));
    if (!permitMatch[2] && method === "PATCH")
      return json(await amendPermit(id, actor, await jsonBody(request)));
  }
  if (path === "/api/admin" && method === "GET")
    return json(await adminData(actor));
  const adminMatch = path.match(
    /^\/api\/admin\/(users|areas|equipment)(?:\/([^/]+))?$/,
  );
  if (
    adminMatch &&
    ((method === "POST" && !adminMatch[2]) ||
      (method === "PATCH" && !!adminMatch[2]))
  ) {
    const fn = { users: saveUser, areas: saveArea, equipment: saveEquipment }[
      adminMatch[1] as "users" | "areas" | "equipment"
    ];
    return json(
      await fn(actor, adminMatch[2], await jsonBody(request)),
      method === "POST" ? 201 : 200,
    );
  }
  throw new DomainError("NOT_FOUND", "API endpoint not found", 404);
});
