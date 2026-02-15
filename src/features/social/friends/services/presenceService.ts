import { firestoreService } from "@/shared/services/firestoreService";
import type { UserPresence } from "@/features/social/friends/types";

const presenceDb = firestoreService<UserPresence>("presence");

export const setOnline = async (uid: string): Promise<void> => {
  await presenceDb.create(uid, { uid, online: true, lastSeen: Date.now() });
};

export const setOffline = async (uid: string): Promise<void> => {
  await presenceDb.update(uid, { online: false, lastSeen: Date.now() });
};

export const getPresence = async (uid: string): Promise<UserPresence | null> => {
  return presenceDb.get(uid);
};

export const getPresences = async (uids: string[]): Promise<Map<string, UserPresence>> => {
  const result = new Map<string, UserPresence>();
  await Promise.all(
    uids.map(async (uid) => {
      const presence = await presenceDb.get(uid);
      if (presence) result.set(uid, presence);
    }),
  );
  return result;
};
