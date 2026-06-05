import type { UserProfile } from "@/features/accounts/user/types";

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080";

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
    throw new Error(body?.message ?? "User profile request failed.");
  }
  return body as T;
};

export const createProfile = async (
  uid: string,
  _email: string,
  _displayName: string,
  _photoURL: string,
): Promise<void> => {
  await getProfile(uid);
};

export const getProfile = async (uid: string): Promise<UserProfile | null> => {
  return request<UserProfile | null>(`/api/users/${encodeURIComponent(uid)}`);
};

export const updateProfile = async (
  _uid: string,
  data: Partial<UserProfile>,
): Promise<void> => {
  await request<UserProfile>("/api/users/me", {
    method: "PATCH",
    body: JSON.stringify({
      displayName: data.displayName,
      photoURL: data.photoURL,
    }),
  });
};

export const removeProfile = async (_uid: string): Promise<void> => {
  await request<void>("/api/users/me", { method: "DELETE" });
};

export const searchByEmail = async (email: string): Promise<UserProfile | null> => {
  return request<UserProfile | null>(`/api/users/search/email?email=${encodeURIComponent(email)}`);
};

export const searchByDisplayName = async (displayName: string): Promise<UserProfile[]> => {
  return request<UserProfile[]>(
    `/api/users/search/display-name?displayName=${encodeURIComponent(displayName)}`,
  );
};

export const updatePeerId = async (_uid: string, peerId: string): Promise<void> => {
  await request<void>("/api/users/me/peer-id", {
    method: "PATCH",
    body: JSON.stringify({ peerId }),
  });
};

export const getPeerId = async (uid: string): Promise<string | null> => {
  const response = await request<{ peerId?: string }>(`/api/users/${encodeURIComponent(uid)}/peer-id`);
  return response.peerId ?? null;
};
