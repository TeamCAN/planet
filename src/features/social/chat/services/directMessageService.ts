import {
  collection,
  addDoc,
  query,
  orderBy,
  onSnapshot,
  limit,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "@/db/firebase/config";
import { MAX_DM_FETCH_SIZE } from "@/features/social/chat/constants";
import { getConversationId } from "@/features/social/friends/services/friendService";
import type { DirectMessage } from "@/features/social/friends/types";

const getMessagesRef = (myUid: string, friendUid: string) => {
  const conversationId = getConversationId(myUid, friendUid);
  return collection(db, "directMessages", conversationId, "messages");
};

export const sendDirectMessage = async (
  myUid: string,
  myName: string,
  friendUid: string,
  content: string,
): Promise<void> => {
  const messagesRef = getMessagesRef(myUid, friendUid);
  await addDoc(messagesRef, {
    senderId: myUid,
    senderName: myName,
    content,
    timestamp: Date.now(),
    read: false,
  });
};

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
