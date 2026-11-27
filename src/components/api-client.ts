export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
  ) {
    super(message);
  }
}
export async function api<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const read = (options.method ?? "GET").toUpperCase() === "GET";
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  async function request(attempt = 0): Promise<Response> {
    const deadline = AbortSignal.timeout(read ? 8000 : 30000);
    try {
      return await fetch(url, {
        ...options,
        credentials: "same-origin",
        headers,
        cache: "no-store",
        signal: options.signal
          ? AbortSignal.any([options.signal, deadline])
          : deadline,
      });
    } catch (error) {
      if (options.signal?.aborted) throw error;
      if (read && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        return request(1);
      }
      throw new ApiError(
        read
          ? "Connection interrupted. Check your connection and retry."
          : "The request did not finish. Refresh the permit to check whether the change was saved before retrying.",
        0,
        read ? "NETWORK_ERROR" : "REQUEST_UNCERTAIN",
      );
    }
  }
  const response = await request();
  const result = await response.json();
  if (!response.ok)
    throw new ApiError(
      result.error ?? "Request failed",
      response.status,
      result.code ?? "REQUEST_FAILED",
    );
  return result as T;
}
export function send<T>(url: string, body: unknown, method = "POST") {
  return api<T>(url, { method, body: JSON.stringify(body) });
}
