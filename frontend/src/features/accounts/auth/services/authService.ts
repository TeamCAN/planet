import { signInWithEmailAndPassword, signOut as firebaseSignOut } from "firebase/auth";
import { auth } from "@/db/firebase/config";
import { apiBaseUrl } from "@/global/utils/backendOrigin";
import type { AuthProviderType, AuthSession, AuthUser } from "@/features/accounts/auth/types";

export const getIdToken = async (): Promise<string> => {
  const user = auth.currentUser;
  if (!user) throw new Error("Firebase 로그인이 필요합니다.");
  return user.getIdToken();
};

// Shared fetch wrapper for the auth API: sends cookies, parses JSON, and throws on non-OK responses.
const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    credentials: "include",
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const body = (await response.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!response.ok) {
    throw new Error(body?.message ?? "Authentication request failed.");
  }
  return body as T;
};

// Logs in with email/password against the backend and returns the resulting user.
export const signIn = async (email: string, password: string): Promise<AuthSession> => {
  const response = await request<AuthSession>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  await signInWithEmailAndPassword(auth, email, password);
  return response;
};

// Registers a new account with email/password and returns the created user.
export const signUp = async (email: string, password: string): Promise<AuthSession> => {
  const response = await request<AuthSession>("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  await signInWithEmailAndPassword(auth, email, password);
  return response;
};

// Thrown when the session request never reached the backend, as opposed to an error response from it.
export class BackendUnreachableError extends Error {
  constructor() {
    super("Backend server is unreachable.");
    this.name = "BackendUnreachableError";
  }
}

// Checks for an existing server session cookie; returns null if unauthenticated instead of throwing.
export const getSession = async (): Promise<AuthSession | null> => {
  if (!auth.currentUser) return null;
  const token = await getIdToken();
  const response = await fetch(`${apiBaseUrl}/api/auth/session`, {
    credentials: "include",
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => {
    throw new BackendUnreachableError();
  });
  if (response.status === 401 || response.status === 403) {
    return null;
  }
  if (!response.ok) {
    throw new Error("Unable to restore login session.");
  }
  return (await response.json()) as AuthSession;
};

// Ends the server-side session.
export const signOut = async (): Promise<void> => {
  try {
    await request<void>("/api/auth/logout", { method: "POST" });
  } finally {
    await firebaseSignOut(auth);
  }
};

// Social login is not yet implemented on the backend; always rejects for now.
export const signInWithProvider = async (_providerType: AuthProviderType): Promise<AuthUser> => {
  throw new Error("Social login is unavailable while backend authentication is being configured.");
};

// Triggers a password reset email for the given address.
export const resetPassword = async (email: string): Promise<void> => {
  await request<void>("/api/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
};
