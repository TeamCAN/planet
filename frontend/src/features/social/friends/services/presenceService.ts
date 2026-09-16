import { firestoreService } from "@/global/services/firestoreService";
import type { UserPresence } from "@/features/social/friends/types";

// Generic Firestore CRUD wrapper scoped to the "presence" collection
const presenceDb = firestoreService<UserPresence>("presence");

// Marks a user as online and records the current time as lastSeen
export const setOnline = async (uid: string): Promise<void> => {
  await presenceDb.create(uid, { uid, online: true, lastSeen: Date.now() });
};

// Marks a user as offline and records the current time as lastSeen
export const setOffline = async (uid: string): Promise<void> => {
  await presenceDb.update(uid, { online: false, lastSeen: Date.now() });
};

// Fetches a single user's presence record
export const getPresence = async (uid: string): Promise<UserPresence | null> => {
  return presenceDb.get(uid);
};

// Fetches presence for multiple users in parallel, keyed by uid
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
