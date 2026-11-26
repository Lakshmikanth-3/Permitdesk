import { ZodError } from "zod";
import { DomainError } from "../domain/model";
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const allowed = new Set<string>();
  if (process.env.APP_URL) allowed.add(new URL(process.env.APP_URL).origin);
  // Vercel supplies these trusted environment values for preview and production aliases.
  // Do not derive an allowed origin from a caller-supplied forwarded-host header.
  for (const host of [
    process.env.VERCEL_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ])
    if (host) allowed.add(`https://${host}`);
  if (process.env.NODE_ENV !== "production")
    allowed.add(new URL(request.url).origin);
  if (!origin || !allowed.has(origin))
    throw new DomainError(
      "BAD_ORIGIN",
      "This action requires a same-origin request",
      403,
    );
}
export async function jsonBody(request: Request) {
  const content = await request.text();
  if (content.length > 65536)
    throw new DomainError(
      "BODY_TOO_LARGE",
      "Request exceeds the 64 KB limit",
      413,
    );
  try {
    return JSON.parse(content);
  } catch {
    throw new DomainError(
      "INVALID_JSON",
      "Send a valid JSON request body",
      400,
    );
  }
}
export function json(data: unknown, status = 200, headers?: HeadersInit) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}
export function handler(fn: (request: Request) => Promise<Response>) {
  return async (request: Request) => {
    try {
      return await fn(request);
    } catch (error) {
      if (error instanceof DomainError)
        return json({ error: error.message, code: error.code }, error.status);
      if (error instanceof ZodError)
        return json(
          {
            error: error.issues
              .map((i) => `${i.path.join(".")}: ${i.message}`)
              .join("; "),
            code: "INVALID_FIELDS",
          },
          422,
        );
      const pg = error as { code?: string };
      if (pg?.code === "P0001")
        return json(
          {
            error:
              "A database safety rule rejected this action. Refresh the permit and check its validity and approvals.",
            code: "SAFETY_RULE",
          },
          409,
        );
      if (pg?.code === "23505")
        return json(
          {
            error:
              "A matching record already exists or this decision was already recorded",
            code: "DUPLICATE",
          },
          409,
        );
      if (pg?.code === "23503")
        return json(
          {
            error:
              "This record is referenced by existing history and cannot be changed that way",
            code: "REFERENCED_RECORD",
          },
          409,
        );
      console.error(
        "PermitDesk request failed:",
        error instanceof Error ? error.message : "Unknown error",
      );
      return json(
        {
          error: "The request could not be completed. Please retry.",
          code: "SERVER_ERROR",
        },
        500,
      );
    }
  };
}
