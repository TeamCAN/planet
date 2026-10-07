import {
  doc,
  getDoc,
  runTransaction,
  arrayUnion,
} from "firebase/firestore";
import { db } from "@/db/firebase/firestore";
import type { FriendInfo, FriendRequest } from "@/features/social/friends/types";
import { FriendServiceError } from "@/features/social/friends/types";

// Max retry attempts for Firestore transactions on contention
const TRANSACTION_MAX_ATTEMPTS = 5;

const friendsRef = (uid: string) => doc(db, "friends", uid);
const requestsRef = (uid: string) => doc(db, "friendRequests", uid);

// Deterministic id for a 1:1 conversation regardless of argument order
const getConversationId = (uidA: string, uidB: string): string =>
  [uidA, uidB].sort().join("_");

const getFriendList = async (uid: string): Promise<FriendInfo[]> => {
  const snapshot = await getDoc(friendsRef(uid));
  return snapshot.data()?.friends ?? [];
};

const getIncomingRequests = async (uid: string): Promise<FriendRequest[]> => {
  const snapshot = await getDoc(requestsRef(uid));
  return snapshot.data()?.incoming ?? [];
};

// Sends a friend request, checking for existing friendship/duplicate requests
// inside a transaction to avoid race conditions
const sendRequest = async (fromUid: string, toUid: string): Promise<void> => {
  try {
    await runTransaction(db, async (transaction) => {
      const [friendSnap, requestSnap] = await Promise.all([
        transaction.get(friendsRef(fromUid)),
        transaction.get(requestsRef(toUid)),
      ]);

      const myFriends: FriendInfo[] = friendSnap.data()?.friends ?? [];
      if (myFriends.some((f) => f.uid === toUid)) {
        throw new FriendServiceError("ALREADY_FRIENDS", "이미 친구입니다.");
      }

      const incoming: FriendRequest[] = requestSnap.data()?.incoming ?? [];
      if (incoming.some((r) => r.fromUid === fromUid)) {
        throw new FriendServiceError("REQUEST_ALREADY_SENT", "이미 요청을 보냈습니다.");
      }

      // uid만 저장 — 이름은 users 컬렉션에서 실시간 조회
      transaction.set(
        requestsRef(toUid),
        { incoming: arrayUnion({ fromUid, sentAt: Date.now() }) },
        { merge: true },
      );
    }, { maxAttempts: TRANSACTION_MAX_ATTEMPTS });
  } catch (err) {
    if (err instanceof FriendServiceError) throw err;
    throw new FriendServiceError("TRANSACTION_FAILED", "친구 요청 전송에 실패했습니다.", err);
  }
};

// Accepts a request: adds each user to the other's friend list and removes
// the request, all within a single transaction
const acceptRequest = async (myUid: string, fromUid: string): Promise<void> => {
  const now = Date.now();

  try {
    await runTransaction(db, async (transaction) => {
      const requestSnap = await transaction.get(requestsRef(myUid));
      const incoming: FriendRequest[] = requestSnap.data()?.incoming ?? [];

      if (!incoming.some((r) => r.fromUid === fromUid)) {
        throw new FriendServiceError("REQUEST_NOT_FOUND", "해당 친구 요청을 찾을 수 없습니다.");
      }

      // uid+addedAt만 저장 — 이름은 users 컬렉션에서 실시간 조회
      transaction.set(
        friendsRef(myUid),
        { friends: arrayUnion({ uid: fromUid, addedAt: now }) },
        { merge: true },
      );
      transaction.set(
        friendsRef(fromUid),
        { friends: arrayUnion({ uid: myUid, addedAt: now }) },
        { merge: true },
      );

      transaction.set(requestsRef(myUid), {
        incoming: incoming.filter((r) => r.fromUid !== fromUid),
      });
    }, { maxAttempts: TRANSACTION_MAX_ATTEMPTS });
  } catch (err) {
    if (err instanceof FriendServiceError) throw err;
    throw new FriendServiceError("TRANSACTION_FAILED", "친구 수락에 실패했습니다.", err);
  }
};

// Removes a pending incoming request without creating a friendship
const rejectRequest = async (myUid: string, fromUid: string): Promise<void> => {
  try {
    await runTransaction(db, async (transaction) => {
      const requestSnap = await transaction.get(requestsRef(myUid));
      const incoming: FriendRequest[] = requestSnap.data()?.incoming ?? [];

      if (!incoming.some((r) => r.fromUid === fromUid)) {
        throw new FriendServiceError("REQUEST_NOT_FOUND", "해당 친구 요청을 찾을 수 없습니다.");
      }

      transaction.set(requestsRef(myUid), {
        incoming: incoming.filter((r) => r.fromUid !== fromUid),
      });
    }, { maxAttempts: TRANSACTION_MAX_ATTEMPTS });
  } catch (err) {
    if (err instanceof FriendServiceError) throw err;
    throw new FriendServiceError("TRANSACTION_FAILED", "요청 거절에 실패했습니다.", err);
  }
};

// Removes the friendship from both users' friend lists in a single transaction
const removeFriend = async (myUid: string, friendUid: string): Promise<void> => {
  try {
    await runTransaction(db, async (transaction) => {
      const [mySnap, theirSnap] = await Promise.all([
        transaction.get(friendsRef(myUid)),
        transaction.get(friendsRef(friendUid)),
      ]);

      const myFriends: FriendInfo[] = mySnap.data()?.friends ?? [];
      if (!myFriends.some((f) => f.uid === friendUid)) {
        throw new FriendServiceError("FRIEND_NOT_FOUND", "친구 목록에 해당 사용자가 없습니다.");
      }

      const theirFriends: FriendInfo[] = theirSnap.data()?.friends ?? [];

      transaction.set(friendsRef(myUid), {
        friends: myFriends.filter((f) => f.uid !== friendUid),
      });
      transaction.set(friendsRef(friendUid), {
        friends: theirFriends.filter((f) => f.uid !== myUid),
      });
    }, { maxAttempts: TRANSACTION_MAX_ATTEMPTS });
  } catch (err) {
    if (err instanceof FriendServiceError) throw err;
    throw new FriendServiceError("TRANSACTION_FAILED", "친구 삭제에 실패했습니다.", err);
  }
};

// Checks whether targetUid is already in myUid's friend list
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
