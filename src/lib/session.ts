import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import type { AuthRole } from "@/lib/auth";

export const SESSION_COOKIE = "solangi_session";

/** "Remember me": 30 days. Otherwise the cookie ends with the browser and the session after a day. */
export const REMEMBER_DAYS = 30;
export const SHORT_SESSION_HOURS = 24;

export type SessionPayload = {
  sub: string;
  phone: string;
  name: string;
  role: AuthRole;
  /** User.sessionVersion when this cookie was issued ("sign out everywhere" bumps it). */
  sv?: number;
  /** UserSession id (one per signed-in device). Missing on cookies issued before devices were tracked. */
  sid?: string;
  /** "Remember me" was ticked. */
  rm?: boolean;
};

function secretKey() {
  const secret = process.env.SOLANGI_AUTH_SECRET || "solangi-local-dev-secret";
  return new TextEncoder().encode(secret);
}

export function sessionLifetimeMs(remember: boolean) {
  return remember ? REMEMBER_DAYS * 86_400_000 : SHORT_SESSION_HOURS * 3_600_000;
}

export async function signSession(payload: SessionPayload): Promise<string> {
  const remember = payload.rm ?? true;
  return new SignJWT({
    phone: payload.phone,
    name: payload.name,
    role: payload.role,
    sv: payload.sv ?? 0,
    ...(payload.sid ? { sid: payload.sid } : {}),
    rm: remember,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(remember ? `${REMEMBER_DAYS}d` : `${SHORT_SESSION_HOURS}h`)
    .sign(secretKey());
}

export async function verifySession(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey());
    if (!payload.sub || typeof payload.phone !== "string") return null;
    return {
      sub: payload.sub,
      phone: payload.phone,
      name: typeof payload.name === "string" ? payload.name : "Solangi Member",
      role: (payload.role as AuthRole) || "customer",
      sv: typeof payload.sv === "number" ? payload.sv : 0,
      sid: typeof payload.sid === "string" ? payload.sid : undefined,
      // Cookies from before "Remember me" existed were all 30-day cookies.
      rm: typeof payload.rm === "boolean" ? payload.rm : true,
    };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<SessionPayload | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return verifySession(token);
}

/** Without "Remember me" the cookie has no max-age, so it ends when the browser closes. */
export async function setSessionCookie(token: string, remember = true) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    ...(remember ? { maxAge: REMEMBER_DAYS * 86_400 } : {}),
  });
}

/** Re-issue the cookie (same device and "Remember me" choice) after the payload changes. */
export async function refreshSessionCookie(payload: SessionPayload) {
  await setSessionCookie(await signSession(payload), payload.rm ?? true);
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}
