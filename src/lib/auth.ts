export type AuthRole = "customer" | "seller" | "admin";

export type AuthUser = {
  id?: string;
  name: string;
  phone: string;
  email?: string;
  city?: string;
  /** When the profile picture last changed; missing when there is none */
  avatarAt?: number;
  role: AuthRole;
};

export const AUTH_STORAGE_KEY = "solangi-auth-user";

export function homeForRole(role: AuthRole): "/account" | "/seller" | "/admin" {
  if (role === "admin") return "/admin";
  if (role === "seller") return "/seller";
  return "/account";
}
