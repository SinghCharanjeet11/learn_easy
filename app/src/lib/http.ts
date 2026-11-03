/** The single HTTP client for the LearnEasy API: credentials, CSRF, error envelope and 401 handling. */

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
export const UNAUTHORIZED_EVENT = "learneasy:unauthorized";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId?: string,
    public readonly details?: unknown,
    public readonly retryAfter?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Envelope = { error?: { code?: string; message?: string; details?: unknown }; request_id?: string };
type RequestOptions = Omit<RequestInit, "body"> & { json?: unknown; body?: BodyInit | null };

export function readCsrfToken(): string {
  if (typeof document === "undefined") return "";
  return (
    document.cookie
      .split("; ")
      .find((cookie) => cookie.startsWith("csrf_token="))
      ?.split("=")
      .slice(1)
      .join("=") ?? ""
  );
}

async function toApiError(response: Response): Promise<ApiError> {
  let envelope: Envelope = {};
  try {
    envelope = (await response.json()) as Envelope;
  } catch {
    // Non-JSON error bodies (proxies, network devices) still produce a readable message.
  }
  const retry = Number(response.headers.get("Retry-After"));
  const message =
    response.status === 429 && retry
      ? `Too many requests. Try again in ${retry} second${retry === 1 ? "" : "s"}.`
      : (envelope.error?.message ?? `Request failed (${response.status})`);
  return new ApiError(
    response.status,
    envelope.error?.code ?? "http_error",
    message,
    envelope.request_id ?? response.headers.get("X-Request-ID") ?? undefined,
    envelope.error?.details,
    retry || undefined,
  );
}

export async function httpWithHeaders<T>(path: string, options: RequestOptions = {}): Promise<{ data: T; headers: Headers }> {
  const { json, headers, ...init } = options;
  const method = (init.method ?? "GET").toUpperCase();
  const body = json !== undefined ? JSON.stringify(json) : init.body;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    body,
    credentials: "include",
    headers: {
      ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(method !== "GET" ? { "X-CSRF-Token": readCsrfToken() } : {}),
      ...headers,
    },
  });
  if (!response.ok) {
    const error = await toApiError(response);
    if (error.status === 401 && typeof window !== "undefined") window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    throw error;
  }
  const data = (response.status === 204 ? undefined : await response.json()) as T;
  return { data, headers: response.headers };
}

export async function http<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return (await httpWithHeaders<T>(path, options)).data;
}

export function errorMessage(reason: unknown, fallback: string): string {
  if (reason instanceof ApiError) return reason.requestId && reason.status >= 500 ? `${reason.message} (reference ${reason.requestId})` : reason.message;
  return reason instanceof Error ? reason.message : fallback;
}
