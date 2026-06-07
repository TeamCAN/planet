import { firestoreService } from "@/global/services/firestoreService";
import type { UserProfile } from "@/features/accounts/user/types";

const userDb = firestoreService<UserProfile>("users");

export const createProfile = async (
  uid: string,
  email: string,
  displayName: string,
  photoURL: string,
): Promise<void> => {
  const existing = await userDb.get(uid);
  if (existing) {
    await userDb.update(uid, { lastLoginAt: Date.now() });
    return;
  }

  await userDb.create(uid, {
    uid,
    email,
    displayName,
    photoURL,
    createdAt: Date.now(),
    lastLoginAt: Date.now(),
  });
};

export const getProfile = async (uid: string): Promise<UserProfile | null> => {
  return userDb.get(uid);
};

export const updateProfile = async (
  uid: string,
  data: Partial<UserProfile>,
): Promise<void> => {
  await userDb.update(uid, data);
};

export const removeProfile = async (uid: string): Promise<void> => {
  await userDb.remove(uid);
};

export const searchByEmail = async (email: string): Promise<UserProfile | null> => {
  const results = await userDb.queryByFilters([
    { field: "email", operator: "==", value: email },
  ]);
  return results[0] ?? null;
};

export const searchByDisplayName = async (displayName: string): Promise<UserProfile[]> => {
  return userDb.queryByFilters([
    { field: "displayName", operator: "==", value: displayName },
  ]);
};

  export const updatePeerId = async (uid: string, peerId: string): Promise<void> => {
    await userDb.update(uid, { peerId } as Partial<UserProfile>);
  };

  export const getPeerId = async (uid: string): Promise<string | null> => {
    const profile = await userDb.get(uid) as (UserProfile & { peerId?: string }) | null;
  return profile?.peerId ?? null;
};
