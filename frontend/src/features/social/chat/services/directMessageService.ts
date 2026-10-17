import {
  collection,
  addDoc,
  query,
  orderBy,
  onSnapshot,
  limit,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "@/db/firebase/firestore";
import { MAX_DM_FETCH_SIZE } from "@/features/social/chat/constants";
import { getConversationId } from "@/features/social/friends/services/friendService";
import type { DirectMessage } from "@/features/social/friends/types";

// Builds the Firestore collection reference for the messages of a given
// 1:1 conversation, keyed by a deterministic conversation id
const getMessagesRef = (myUid: string, friendUid: string) => {
  const conversationId = getConversationId(myUid, friendUid);
  return collection(db, "directMessages", conversationId, "messages");
};

// myName 미저장 — 이름은 users 컬렉션에서 실시간 조회
export const sendDirectMessage = async (
  myUid: string,
  friendUid: string,
  content: string,
): Promise<void> => {
  const messagesRef = getMessagesRef(myUid, friendUid);
  await addDoc(messagesRef, {
    senderId: myUid,
    content,
    timestamp: Date.now(),
    read: false,
  });
};

// Subscribes to real-time updates for a conversation's messages, calling
// onMessages with the latest (up to MAX_DM_FETCH_SIZE) messages on each change
export const subscribeToMessages = (
  myUid: string,
  friendUid: string,
  onMessages: (messages: DirectMessage[]) => void,
): Unsubscribe => {
  const messagesRef = getMessagesRef(myUid, friendUid);
  const q = query(messagesRef, orderBy("timestamp", "asc"), limit(MAX_DM_FETCH_SIZE));

  return onSnapshot(q, (snapshot) => {
    const messages = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    })) as DirectMessage[];
    onMessages(messages);
  });
};
