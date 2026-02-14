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
import { getConversationId } from "@/features/friends/services/friendService";
import type { DirectMessage } from "@/features/friends/types";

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
  const q = query(messagesRef, orderBy("timestamp", "asc"), limit(100));

  return onSnapshot(q, (snapshot) => {
    const messages = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    })) as DirectMessage[];
    onMessages(messages);
  });
};
