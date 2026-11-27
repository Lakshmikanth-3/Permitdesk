import test from "node:test";
import assert from "node:assert/strict";
import { api, send, ApiError } from "../src/components/api-client";

test("a failed read retries once without caching or dropping the request deadline", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (_url, options) => {
    calls++;
    assert.equal(options?.cache, "no-store");
    assert.equal(options?.credentials, "same-origin");
    assert(options?.signal instanceof AbortSignal);
    if (calls === 1) throw new TypeError("Temporary network failure");
    return Response.json({ ok: true });
  };
  try {
    assert.deepEqual(await api("/api/session"), { ok: true });
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = original;
  }
});
test("a timed-out mutation is never automatically repeated", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw new TypeError("Connection lost after sending");
  };
  try {
    await assert.rejects(
      () => send("/api/permits/id/actions", { action: "approve_area" }),
      (error: unknown) =>
        error instanceof ApiError && error.code === "REQUEST_UNCERTAIN",
    );
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = original;
  }
});
test("a permission denial retains its server error and is not retried", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json(
      { error: "Not permitted", code: "FORBIDDEN" },
      { status: 403 },
    );
  };
  try {
    await assert.rejects(
      () => api("/api/admin"),
      (error: unknown) =>
        error instanceof ApiError &&
        error.status === 403 &&
        error.code === "FORBIDDEN",
    );
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = original;
  }
});
test("caller cancellation stops immediately without a retry", async () => {
  const original = globalThis.fetch;
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw new DOMException("Cancelled", "AbortError");
  };
  try {
    await assert.rejects(
      () => api("/api/session", { signal: controller.signal }),
      (error: unknown) =>
        error instanceof DOMException && error.name === "AbortError",
    );
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = original;
  }
});
