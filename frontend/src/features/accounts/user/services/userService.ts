import { apiBaseUrl } from "@/global/utils/backendOrigin";
import { getIdToken } from "@/features/accounts/auth/services/authService";
import type { UserProfile } from "@/features/accounts/user/types";
import { settingsSync } from '@/features/accounts/settings/services/settingsSyncRuntime';
import { useAuthStore } from '@/features/accounts/auth/stores/useAuthStore';
import { apiRequest } from '@/global/services/apiClient';

// Shared fetch wrapper for the user API: attaches the Firebase id token, sends cookies,
// parses JSON, and throws on non-OK responses.
const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const token = await getIdToken();
  const response = await fetch(`${apiBaseUrl}${path}`, {
    credentials: "include",
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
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

// Profile creation happens server-side on signup; this just triggers a fetch to confirm/warm it.
export const createProfile = async (
  uid: string,
  _email: string,
  _displayName: string,
  _photoURL: string,
): Promise<void> => {
  await getProfile(uid);
};

// Fetches a user's profile by uid.
export const getProfile = async (uid: string): Promise<UserProfile | null> => {
  return request<UserProfile | null>(`/api/users/${encodeURIComponent(uid)}`);
};

// Updates the current user's profile (uid is implicit from the session on the backend).
export const updateProfile = async (
  _uid: string,
  data: Partial<UserProfile>,
): Promise<void> => {
  await request<UserProfile>("/api/users/me", {
    method: "PATCH",
    body: JSON.stringify({
      displayName: data.displayName,
      photoURL: data.photoURL,
      lastEntryNickname: data.lastEntryNickname,
    }),
  });
};

// Deletes the current user's profile.
export const removeProfile = async (_uid: string): Promise<void> => {
  const uid = useAuthStore.getState().user?.uid;
  if (!uid || uid !== _uid) throw new Error('현재 계정만 삭제할 수 있습니다.');
  settingsSync.stop();
  try {
    await apiRequest<void>(uid, "/api/users/me", { method: "DELETE" });
    settingsSync.deleteCache(uid);
    useAuthStore.getState().clearUser();
  } catch (error) {
    if (useAuthStore.getState().user?.uid === uid) settingsSync.start(uid);
    throw error;
  }
};

// Looks up a user profile by exact email match.
export const searchByEmail = async (email: string): Promise<UserProfile | null> => {
  return request<UserProfile | null>(`/api/users/search/email?email=${encodeURIComponent(email)}`);
};

// Looks up user profiles matching a display name (may return multiple matches).
export const searchByDisplayName = async (displayName: string): Promise<UserProfile[]> => {
  return request<UserProfile[]>(
    `/api/users/search/display-name?displayName=${encodeURIComponent(displayName)}`,
  );
};

// Updates the current user's P2P networking peer id (for the current session).
export const updatePeerId = async (_uid: string, peerId: string): Promise<void> => {
  await request<void>("/api/users/me/peer-id", {
    method: "PATCH",
    body: JSON.stringify({ peerId }),
  });
};

// Fetches a user's current P2P networking peer id, if one is set.
export const getPeerId = async (uid: string): Promise<string | null> => {
  const response = await request<{ peerId?: string }>(`/api/users/${encodeURIComponent(uid)}/peer-id`);
  return response.peerId ?? null;
};
