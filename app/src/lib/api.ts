import type { paths } from "@/types/api.gen";

type RegisterResult = paths["/api/v1/auth/register"]["post"]["responses"][201]["content"]["application/json"];
type LoginResult = paths["/api/v1/auth/login"]["post"]["responses"][200]["content"]["application/json"];
type MeResult = paths["/api/v1/auth/me"]["get"]["responses"][200]["content"]["application/json"];
type LogoutResult = paths["/api/v1/auth/logout"]["post"]["responses"][200]["content"]["application/json"];

const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...init.headers },
  });
  if (!response.ok) {
    throw new Error(`Request failed (${response.status})`);
  }
  return (await response.json()) as T;
}

export const api = {
  register: (email: string, password: string) =>
    request<RegisterResult>("/api/v1/auth/register", { method: "POST", body: JSON.stringify({ email, password }) }),
  login: (email: string, password: string) =>
    request<LoginResult>("/api/v1/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  me: () => request<MeResult>("/api/v1/auth/me"),
  logout: (csrfToken: string) =>
    request<LogoutResult>("/api/v1/auth/logout", {
      method: "POST",
      headers: { "X-CSRF-Token": csrfToken },
    }),
};

export type SessionUser = MeResult;
