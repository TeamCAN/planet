import { signInWithEmailAndPassword, signOut as firebaseSignOut } from "firebase/auth";
import { auth } from "@/db/firebase/config";
import type { AuthProviderType, AuthUser } from "@/features/accounts/auth/types";

interface AuthResponse {
  user: AuthUser;
  message?: string;
}

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080";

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
export const signIn = async (email: string, password: string): Promise<AuthUser> => {
  const response = await request<AuthResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  await signInWithEmailAndPassword(auth, email, password);
  return response.user;
};

// Registers a new account with email/password and returns the created user.
export const signUp = async (email: string, password: string): Promise<AuthUser> => {
  const response = await request<AuthResponse>("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  await signInWithEmailAndPassword(auth, email, password);
  return response.user;
};

// Checks for an existing server session cookie; returns null if unauthenticated instead of throwing.
export const getSession = async (): Promise<AuthUser | null> => {
  if (!auth.currentUser) return null;
  const token = await getIdToken();
  const response = await fetch(`${apiBaseUrl}/api/auth/session`, {
    credentials: "include",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (response.status === 401 || response.status === 403) {
    return null;
  }
  if (!response.ok) {
    throw new Error("Unable to restore login session.");
  }
  const body = (await response.json()) as AuthResponse;
  return body.user;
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
