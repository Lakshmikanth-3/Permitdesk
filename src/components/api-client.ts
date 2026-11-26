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
  const response = await fetch(url, {
    ...options,
    credentials: "same-origin",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
    cache: "no-store",
  });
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
