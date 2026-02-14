import { firestoreService } from "@/shared/services/firestoreService";
import type { FriendList, FriendRequestList, FriendInfo, FriendRequest } from "@/features/friends/types";

const friendDb = firestoreService<FriendList>("friends");
const requestDb = firestoreService<FriendRequestList>("friendRequests");

const getConversationId = (uidA: string, uidB: string): string => {
  return [uidA, uidB].sort().join("_");
};

const getFriendList = async (uid: string): Promise<FriendInfo[]> => {
  const data = await friendDb.get(uid);
  return data?.friends ?? [];
};

const getIncomingRequests = async (uid: string): Promise<FriendRequest[]> => {
  const data = await requestDb.get(uid);
  return data?.incoming ?? [];
};

const sendRequest = async (fromUid: string, fromName: string, toUid: string): Promise<void> => {
  const existing = await getIncomingRequests(toUid);
  if (existing.some((r) => r.fromUid === fromUid)) return;

  const myFriends = await getFriendList(fromUid);
  if (myFriends.some((f) => f.uid === toUid)) return;

  await requestDb.create(toUid, {
    incoming: [...existing, { fromUid, fromName, sentAt: Date.now() }],
  });
};

const acceptRequest = async (
  myUid: string,
  myName: string,
  fromUid: string,
  fromName: string,
): Promise<void> => {
  const now = Date.now();

  const myFriends = await getFriendList(myUid);
  await friendDb.create(myUid, {
    friends: [...myFriends, { uid: fromUid, displayName: fromName, addedAt: now }],
  });

  const theirFriends = await getFriendList(fromUid);
  await friendDb.create(fromUid, {
    friends: [...theirFriends, { uid: myUid, displayName: myName, addedAt: now }],
  });

  const requests = await getIncomingRequests(myUid);
  await requestDb.create(myUid, {
    incoming: requests.filter((r) => r.fromUid !== fromUid),
  });
};

const rejectRequest = async (myUid: string, fromUid: string): Promise<void> => {
  const requests = await getIncomingRequests(myUid);
  await requestDb.create(myUid, {
    incoming: requests.filter((r) => r.fromUid !== fromUid),
  });
};

const removeFriend = async (myUid: string, friendUid: string): Promise<void> => {
  const myFriends = await getFriendList(myUid);
  await friendDb.create(myUid, {
    friends: myFriends.filter((f) => f.uid !== friendUid),
  });

  const theirFriends = await getFriendList(friendUid);
  await friendDb.create(friendUid, {
    friends: theirFriends.filter((f) => f.uid !== myUid),
  });
};

const isFriend = async (myUid: string, targetUid: string): Promise<boolean> => {
  const friends = await getFriendList(myUid);
  return friends.some((f) => f.uid === targetUid);
};

export {
  getFriendList,
  getIncomingRequests,
  sendRequest,
  acceptRequest,
  rejectRequest,
  removeFriend,
  isFriend,
  getConversationId,
};
