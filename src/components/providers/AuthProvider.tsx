"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { AuthRole, AuthUser } from "@/lib/auth";
import { AUTH_STORAGE_KEY } from "@/lib/auth";
import { apiGet, apiPost } from "@/lib/api-client";

/** A sign-up or two-step sign-in waiting for the emailed code. */
export type PendingVerify = {
  phone: string;
  mode: "register" | "2fa";
  emailMasked?: string;
  demoHint?: string;
  /** Where to go once signed in (from the account-type tabs). */
  next?: string;
};

type Result = { ok: true; user: AuthUser } | { ok: false; error: string };

type AuthContextValue = {
  user: AuthUser | null;
  pending: PendingVerify | null;
  ready: boolean;
  backend: boolean;
  /** Mobile/email + password. `twoFactor` means a code was emailed and the verify page takes over. */
  signIn: (input: {
    login: string;
    password: string;
    remember: boolean;
    next?: string;
  }) => Promise<Result | { ok: true; twoFactor: true }>;
  register: (input: {
    name: string;
    phone: string;
    email: string;
    password: string;
    next?: string;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  completeVerify: (otp: string) => Promise<Result>;
  resendCode: () => Promise<{ ok: true } | { ok: false; error: string }>;
  /** Use a user returned by a password sign-in (admins). */
  adoptUser: (user: AuthUser) => void;
  updateUser: (patch: Partial<AuthUser>) => void;
  signOut: () => Promise<void>;
  clearPending: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const PENDING_KEY = "solangi-auth-pending";

function errorText(err: unknown) {
  return err instanceof Error && err.message ? err.message : "Something went wrong. Please try again.";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [pending, setPendingState] = useState<PendingVerify | null>(null);
  const [ready, setReady] = useState(false);
  const [backend, setBackend] = useState(false);

  // The verify step survives a refresh (no secrets are kept: just the phone and where the code went).
  const setPending = useCallback((next: PendingVerify | null) => {
    setPendingState(next);
    try {
      if (next) sessionStorage.setItem(PENDING_KEY, JSON.stringify(next));
      else sessionStorage.removeItem(PENDING_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    try {
      const raw = sessionStorage.getItem(PENDING_KEY);
      if (raw) setPendingState(JSON.parse(raw) as PendingVerify);
    } catch {
      /* ignore */
    }
    (async () => {
      try {
        const health = await apiGet<{ ok: boolean }>("/api/health");
        if (!cancelled) setBackend(Boolean(health.ok));
        const me = await apiGet<{ user: AuthUser | null }>("/api/auth/me");
        if (cancelled) return;
        // The server is the source of truth: no session there means signed out here,
        // even if this browser still remembers an older sign-in.
        setUser(me.user);
        try {
          if (me.user) localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(me.user));
          else localStorage.removeItem(AUTH_STORAGE_KEY);
        } catch {
          /* ignore */
        }
        setReady(true);
        return;
      } catch {
        if (!cancelled) setBackend(false);
      }

      // Server unreachable: show the last known user so the page isn't blank.
      try {
        const raw = localStorage.getItem(AUTH_STORAGE_KEY);
        if (raw && !cancelled) setUser(JSON.parse(raw) as AuthUser);
      } catch {
        /* ignore */
      }
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistLocal = useCallback((next: AuthUser | null) => {
    setUser(next);
    try {
      if (next) localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(next));
      else localStorage.removeItem(AUTH_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  const signIn = useCallback<AuthContextValue["signIn"]>(
    async ({ login, password, remember, next }) => {
      try {
        const res = await apiPost<
          | { user: AuthUser }
          | { twoFactor: true; phone: string; emailMasked: string; hint?: string }
        >("/api/auth/login", { login: login.trim(), password, remember });
        setBackend(true);
        if ("twoFactor" in res) {
          setPending({ phone: res.phone, mode: "2fa", emailMasked: res.emailMasked, demoHint: res.hint, next });
          return { ok: true, twoFactor: true };
        }
        persistLocal(res.user);
        return { ok: true, user: res.user };
      } catch (err) {
        return { ok: false, error: errorText(err) };
      }
    },
    [persistLocal, setPending],
  );

  const register = useCallback<AuthContextValue["register"]>(
    async ({ name, phone, email, password, next }) => {
      try {
        const res = await apiPost<{ phone: string; emailMasked: string; hint?: string }>("/api/auth/register", {
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          password,
        });
        setBackend(true);
        setPending({ phone: res.phone, mode: "register", emailMasked: res.emailMasked, demoHint: res.hint, next });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: errorText(err) };
      }
    },
    [setPending],
  );

  const completeVerify = useCallback<AuthContextValue["completeVerify"]>(
    async (otp) => {
      if (!pending) return { ok: false, error: "Start again" };
      const code = otp.replace(/\s/g, "");
      if (!/^\d{6}$/.test(code)) return { ok: false, error: "Enter the 6-digit code" };
      try {
        const res = await apiPost<{ user: AuthUser }>("/api/auth/verify-otp", {
          phone: pending.phone,
          code,
          purpose: pending.mode,
        });
        persistLocal(res.user);
        setPending(null);
        setBackend(true);
        return { ok: true, user: res.user };
      } catch (err) {
        return { ok: false, error: errorText(err) };
      }
    },
    [pending, persistLocal, setPending],
  );

  const resendCode = useCallback<AuthContextValue["resendCode"]>(async () => {
    if (!pending) return { ok: false, error: "Start again" };
    try {
      const res = await apiPost<{ emailMasked: string; hint?: string }>("/api/auth/resend-code", {
        phone: pending.phone,
        purpose: pending.mode,
      });
      setPending({ ...pending, emailMasked: res.emailMasked, demoHint: res.hint });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: errorText(err) };
    }
  }, [pending, setPending]);

  const adoptUser = useCallback(
    (next: AuthUser) => {
      persistLocal(next);
      setBackend(true);
    },
    [persistLocal],
  );

  const updateUser = useCallback((patch: Partial<AuthUser>) => {
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const signOut = useCallback(async () => {
    try {
      await apiPost("/api/auth/logout", {});
    } catch {
      /* ignore */
    }
    persistLocal(null);
    setPending(null);
  }, [persistLocal, setPending]);

  const clearPending = useCallback(() => setPending(null), [setPending]);

  const value = useMemo(
    () => ({
      user,
      pending,
      ready,
      backend,
      signIn,
      register,
      completeVerify,
      resendCode,
      adoptUser,
      updateUser,
      signOut,
      clearPending,
    }),
    [user, pending, ready, backend, signIn, register, completeVerify, resendCode, adoptUser, updateUser, signOut, clearPending],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

export type { AuthRole };
