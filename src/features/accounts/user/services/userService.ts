import { firestoreService } from "@/shared/services/firestoreService";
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
