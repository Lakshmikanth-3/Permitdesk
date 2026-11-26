import { z } from "zod";
import { Actor, ensure, roles } from "../domain/model";
import { hashPassword } from "./auth";
import { one, rows, transaction } from "./db";
export function requireAdmin(actor: Actor) {
  ensure(
    actor.role === "ADMIN",
    "FORBIDDEN",
    "Administrator access is required",
    403,
  );
}
export async function adminData(actor: Actor) {
  requireAdmin(actor);
  const [users, plants, areas, equipment] = await Promise.all([
    rows(
      "SELECT id,name,email,role,active,coalesce((SELECT jsonb_agg(area_id) FROM user_areas WHERE user_id=users.id),'[]') AS area_ids FROM users ORDER BY name",
    ),
    rows("SELECT * FROM plants ORDER BY name"),
    rows(
      "SELECT a.*,p.name AS plant_name FROM areas a JOIN plants p ON p.id=a.plant_id ORDER BY p.name,a.name",
    ),
    rows(
      "SELECT e.*,a.name AS area_name,p.name AS plant_name FROM equipment e JOIN areas a ON a.id=e.area_id JOIN plants p ON p.id=a.plant_id ORDER BY tag",
    ),
  ]);
  return { users, plants, areas, equipment };
}
const userSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.email().transform((v) => v.toLowerCase().trim()),
    role: z.enum(roles),
    active: z.boolean(),
    areaIds: z.array(z.uuid()).max(100),
    password: z.string().min(12).max(128).optional(),
  })
  .strict();
export async function saveUser(
  actor: Actor,
  id: string | undefined,
  raw: unknown,
) {
  requireAdmin(actor);
  if (id) z.uuid().parse(id);
  const body = userSchema.parse(raw);
  if (!id)
    ensure(
      body.password,
      "PASSWORD_REQUIRED",
      "A password of at least 12 characters is required",
      422,
    );
  if (id === actor.id)
    ensure(
      body.active && body.role === "ADMIN",
      "KEEP_ADMIN",
      "Keep your own administrator account enabled",
      422,
    );
  const password = body.password ? await hashPassword(body.password) : null;
  return transaction(async (c) => {
    await c.query(
      "SELECT pg_advisory_xact_lock(hashtext('permitdesk_admin_users'))",
    );
    const current = await one<{ role: string; active: boolean }>(
      "SELECT role,active FROM users WHERE id=$1",
      [actor.id],
      c,
    );
    ensure(
      current?.active && current.role === "ADMIN",
      "FORBIDDEN",
      "Administrator access is required",
      403,
    );
    let userId = id;
    if (id) {
      const existing = await one<{ id: string }>(
        "SELECT id FROM users WHERE id=$1 FOR UPDATE",
        [id],
        c,
      );
      ensure(existing, "NOT_FOUND", "User not found", 404);
      await c.query(
        "UPDATE users SET name=$2,email=$3,role=$4,active=$5,password_hash=coalesce($6,password_hash) WHERE id=$1",
        [id, body.name, body.email, body.role, body.active, password],
      );
      await c.query("DELETE FROM sessions WHERE user_id=$1", [id]);
    } else
      userId = (await one<{ id: string }>(
        "INSERT INTO users(name,email,role,active,password_hash) VALUES($1,$2,$3,$4,$5) RETURNING id",
        [body.name, body.email, body.role, body.active, password],
        c,
      ))!.id;
    await c.query("DELETE FROM user_areas WHERE user_id=$1", [userId]);
    if (body.role === "AREA_OWNER")
      for (const areaId of new Set(body.areaIds))
        await c.query("INSERT INTO user_areas(user_id,area_id) VALUES($1,$2)", [
          userId,
          areaId,
        ]);
    return { id: userId };
  });
}
export async function saveArea(
  actor: Actor,
  id: string | undefined,
  raw: unknown,
) {
  requireAdmin(actor);
  if (id) z.uuid().parse(id);
  const body = z
    .object({
      name: z.string().trim().min(2).max(150),
      plantId: z.uuid(),
      active: z.boolean(),
    })
    .strict()
    .parse(raw);
  return transaction(async (c) => {
    if (id) {
      const existing = await one<{ plantId: string }>(
        "SELECT plant_id FROM areas WHERE id=$1 FOR UPDATE",
        [id],
        c,
      );
      ensure(existing, "NOT_FOUND", "Area not found", 404);
      ensure(
        existing.plantId === body.plantId,
        "IMMUTABLE_LOCATION",
        "An area cannot be moved between plants; create a new area instead",
        422,
      );
      await c.query("UPDATE areas SET name=$2,active=$3 WHERE id=$1", [
        id,
        body.name,
        body.active,
      ]);
      return { id };
    }
    return one(
      "INSERT INTO areas(name,plant_id,active) VALUES($1,$2,$3) RETURNING id",
      [body.name, body.plantId, body.active],
      c,
    );
  });
}
export async function saveEquipment(
  actor: Actor,
  id: string | undefined,
  raw: unknown,
) {
  requireAdmin(actor);
  if (id) z.uuid().parse(id);
  const body = z
    .object({
      name: z.string().trim().min(2).max(150),
      tag: z.string().trim().min(2).max(80),
      areaId: z.uuid(),
      active: z.boolean(),
    })
    .strict()
    .parse(raw);
  return transaction(async (c) => {
    if (id) {
      const existing = await one<{ areaId: string }>(
        "SELECT area_id FROM equipment WHERE id=$1 FOR UPDATE",
        [id],
        c,
      );
      ensure(existing, "NOT_FOUND", "Equipment not found", 404);
      if (existing.areaId !== body.areaId)
        ensure(
          !(await one(
            "SELECT 1 FROM permits WHERE equipment_id=$1 LIMIT 1",
            [id],
            c,
          )),
          "IMMUTABLE_LOCATION",
          "Equipment with permit history cannot move areas; retire it and create a new tag",
          422,
        );
      await c.query(
        "UPDATE equipment SET name=$2,tag=$3,area_id=$4,active=$5 WHERE id=$1",
        [id, body.name, body.tag, body.areaId, body.active],
      );
      return { id };
    }
    return one(
      "INSERT INTO equipment(name,tag,area_id,active) VALUES($1,$2,$3,$4) RETURNING id",
      [body.name, body.tag, body.areaId, body.active],
      c,
    );
  });
}
