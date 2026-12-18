import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./supabase-config";
const AUTH_STORAGE_KEY = "the-blk-shelf-reader-session";

export type ReaderUser = {
  id: string;
  email?: string;
  user_metadata?: { display_name?: string };
};

export type ReaderSession = {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  expires_at: number;
  user: ReaderUser;
  recovery?: true;
};

type AuthPayload = Partial<ReaderSession> & Partial<ReaderUser> & {
  user?: ReaderUser;
  message?: string;
  msg?: string;
  error_description?: string;
  error_code?: string;
  code?: string | number;
};

class ReaderAuthError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ReaderAuthError";
  }
}

let sessionRestore: Promise<ReaderSession | null> | null = null;

function authError(payload: AuthPayload, fallback: string) {
  return payload.error_description || payload.msg || payload.message || fallback;
}

async function authRequest(path: string, init: RequestInit = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        apikey: SUPABASE_ANON_KEY,
        "Content-Type": "application/json",
        ...(init.headers || {}),
      },
    });
    const payload = (await response.json().catch(() => ({}))) as AuthPayload;
    if (controller.signal.aborted) throw new Error("Request timed out");
    if (!response.ok) {
      const code = payload.code || payload.error_code;
      if (code === "email_address_not_authorized") {
        throw new ReaderAuthError("The email service isn't configured to send account emails to this address yet. Please contact The BLK Shelf.", response.status);
      }
      if (code === "over_email_send_rate_limit") {
        throw new ReaderAuthError("The account email sending limit has been reached. Please try again later.", response.status);
      }
      throw new ReaderAuthError(authError(payload, "We couldn't complete that request."), response.status);
    }
    return payload;
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("The account service is taking too long to respond. Please try again.");
    }
    if (error instanceof TypeError) {
      throw new Error("Couldn't connect to the account service. Check your connection and try again.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function toSession(payload: AuthPayload): ReaderSession {
  if (!payload.access_token || !payload.refresh_token || !payload.user?.id) {
    throw new Error("Your session could not be started. Please try again.");
  }
  return {
    access_token: payload.access_token,
    refresh_token: payload.refresh_token,
    expires_in: payload.expires_in,
    expires_at: Date.now() + Math.max(60, payload.expires_in || 3600) * 1000,
    user: payload.user,
  };
}

function saveSession(session: ReaderSession | null) {
  if (typeof window === "undefined") return;
  if (session) window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  else window.localStorage.removeItem(AUTH_STORAGE_KEY);
}

export function readerDisplayName(session: ReaderSession) {
  return session.user.user_metadata?.display_name?.trim() || session.user.email || "Reader";
}

export async function createReaderAccount(name: string, email: string, password: string, redirectTo: string) {
  const payload = await authRequest(`/signup?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: "POST",
    body: JSON.stringify({ email, password, data: { display_name: name.trim() } }),
  });
  if (!payload.access_token) return null;
  const session = toSession(payload);
  saveSession(session);
  return session;
}

export async function resendReaderConfirmation(email: string, redirectTo: string) {
  const address = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    throw new Error("Enter the email address you used to create your account.");
  }
  await authRequest(`/resend?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: "POST",
    body: JSON.stringify({ type: "signup", email: address }),
  });
}

export async function requestReaderPasswordReset(email: string, redirectTo: string) {
  const address = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    throw new Error("Enter the email address you used to create your account.");
  }
  await authRequest(`/recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: "POST",
    body: JSON.stringify({ email: address }),
  });
}

export async function discardReaderRecovery(session: ReaderSession) {
  if (!session.recovery) return;
  try {
    await authRequest("/logout?scope=local", {
      method: "POST",
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
  } catch { /* A recovery session is never stored on this device. */ }
}

export async function resetReaderPassword(session: ReaderSession, password: string) {
  if (!session.recovery || session.expires_at <= Date.now()) {
    throw new Error("That password reset link has expired. Request a new link.");
  }
  if (password.length < 8) throw new Error("Your password needs at least 8 characters.");
  try {
    const payload = await authRequest("/user", {
      method: "PUT",
      headers: { Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ password }),
    });
    if (verifiedUser(payload).id !== session.user.id) throw new Error("Your account could not be verified.");
  } catch (error) {
    if (error instanceof ReaderAuthError && [401, 403].includes(error.status)) {
      throw new Error("That password reset link has expired. Request a new link.");
    }
    throw error;
  }
  saveSession(null);
  void discardReaderRecovery(session);
}

export async function signInReader(email: string, password: string) {
  const payload = await authRequest("/token?grant_type=password", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  const session = toSession(payload);
  saveSession(session);
  return session;
}

function verifiedUser(payload: AuthPayload): ReaderUser {
  const user = payload.user || payload;
  if (typeof user.id !== "string" || !user.id) {
    throw new Error("Your account could not be checked. Please try logging in again.");
  }
  return user as ReaderUser;
}

async function restoreSession() {
  // Supabase's email confirmation returns tokens in the fragment. Remove them
  // from the address bar before awaiting requests or showing account errors.
  const callback = new URLSearchParams(window.location.hash.slice(1));
  const hasCallback = ["access_token", "refresh_token", "error", "error_code", "error_description"].some(key => callback.has(key));
  if (hasCallback) {
    const recovery = callback.get("type") === "recovery";
    if (recovery) saveSession(null);
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
    if (callback.has("error") || callback.has("error_code") || callback.has("error_description")) {
      throw new Error("That account email link has expired or couldn't be completed. Request a new email and use the latest link.");
    }
    const accessToken = callback.get("access_token");
    const refreshToken = callback.get("refresh_token");
    if (!accessToken || !refreshToken) {
      throw new Error("That account email link is incomplete. Request a new email and use the latest link.");
    }
    const payload = await authRequest("/user", { headers: { Authorization: `Bearer ${accessToken}` } });
    const duration = Number(callback.get("expires_in"));
    const session = toSession({
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: Number.isFinite(duration) && duration > 0 ? Math.min(duration, 3600) : 3600,
      user: verifiedUser(payload),
    });
    // Never trust an account ID from the URL or persist an unverified token.
    if (recovery) return { ...session, recovery: true as const };
    saveSession(session);
    return session;
  }

  const saved = window.localStorage.getItem(AUTH_STORAGE_KEY);
  if (!saved) return null;

  let session: ReaderSession;
  try {
    session = JSON.parse(saved) as ReaderSession;
    if (session?.recovery || !session?.access_token || !session.refresh_token || !Number.isFinite(session.expires_at)) throw new Error("Missing session");
  } catch {
    saveSession(null);
    return null;
  }

  try {
    if (session.expires_at <= Date.now() + 60_000) {
      const payload = await authRequest("/token?grant_type=refresh_token", {
        method: "POST",
        body: JSON.stringify({ refresh_token: session.refresh_token }),
      });
      session = toSession(payload);
    } else {
      const payload = await authRequest("/user", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      session.user = verifiedUser(payload);
    }
    saveSession(session);
    return session;
  } catch (error) {
    // A lost connection, server outage or rate limit must not erase the login.
    if (error instanceof ReaderAuthError && [400, 401, 403].includes(error.status)) {
      saveSession(null);
      return null;
    }
    throw error;
  }
}

export async function restoreReaderSession() {
  if (typeof window === "undefined") return null;
  // React can initialize twice; share the result so consuming the URL fragment
  // once or rotating a refresh token cannot leave the second caller signed out.
  if (sessionRestore) return sessionRestore;
  const pending = restoreSession();
  sessionRestore = pending;
  try {
    return await pending;
  } finally {
    if (sessionRestore === pending) sessionRestore = null;
  }
}

export async function signOutReader(session: ReaderSession | null) {
  try {
    if (session?.access_token) {
      await authRequest("/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
    }
  } finally {
    saveSession(null);
  }
}
