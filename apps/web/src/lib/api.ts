let refreshing: Promise<Response> | undefined;
export async function api<T = unknown>(
  path: string,
  method = "GET",
  body?: unknown,
  retry = true,
  headers: Record<string, string> = {},
): Promise<T> {
  const res = await fetch("/api/v1/" + path, {
    method,
    headers: {
      ...headers,
      "Content-Type": "application/json",
      "X-InfraMesh": "1",
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (res.status === 401 && retry && !path.startsWith("auth/")) {
    refreshing ??= fetch("/api/v1/auth/refresh", {
      method: "POST",
      headers: { "X-InfraMesh": "1" },
    }).finally(() => {
      refreshing = undefined;
    });
    if ((await refreshing).ok)
      return api<T>(path, method, body, false, headers);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok)
    throw new Error(data?.error || "Service unavailable. Please try again.");
  return data;
}
export type Api = <T>(
  path: string,
  method?: string,
  body?: unknown,
) => Promise<T>;
