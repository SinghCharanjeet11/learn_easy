import type { components } from "@/types/api.gen";
import { http } from "./http";

type AuthResponse = components["schemas"]["AuthResponse"];
type StatusResponse = components["schemas"]["StatusResponse"];
export type SessionUser = components["schemas"]["UserResponse"];

export const api = {
  register: (email: string, password: string) => http<AuthResponse>("/api/v1/auth/register", { method: "POST", json: { email, password } }),
  login: (email: string, password: string) => http<AuthResponse>("/api/v1/auth/login", { method: "POST", json: { email, password } }),
  me: () => http<SessionUser>("/api/v1/auth/me"),
  logout: () => http<StatusResponse>("/api/v1/auth/logout", { method: "POST" }),
  logoutAll: () => http<StatusResponse>("/api/v1/auth/logout-all", { method: "POST" }),
  changePassword: (current_password: string, new_password: string) =>
    http<AuthResponse>("/api/v1/auth/password", { method: "POST", json: { current_password, new_password } }),
  deleteAccount: (password: string) => http<void>("/api/v1/auth/account", { method: "DELETE", json: { password } }),
};
