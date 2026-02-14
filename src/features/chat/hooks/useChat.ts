import { useCallback } from "react";
import { useChatStore } from "@/features/chat/stores/useChatStore";
import { useNetworkStore } from "@/features/network/usePeerNetwork";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { sendDirectMessage } from "@/features/chat/services/directMessageService";
import { MAX_MESSAGE_LENGTH } from "@/features/chat/constants";
import type { ChatChannel, ChatMessage } from "@/features/chat/types";

export const useChat = () => {
  const messages = useChatStore((state) => state.messages);
  const activeChannel = useChatStore((state) => state.activeChannel);
  const setActiveChannel = useChatStore((state) => state.setActiveChannel);
  const getMessagesByChannel = useChatStore((state) => state.getMessagesByChannel);

  const user = useAuthStore((state) => state.user);

  const sendMessage = useCallback(
    (content: string, channel?: ChatChannel, targetId?: string) => {
      const trimmed = content.trim();
      if (!trimmed || trimmed.length > MAX_MESSAGE_LENGTH) return;

      const resolvedChannel = channel ?? useChatStore.getState().activeChannel;

      const message: ChatMessage = {
        id: `${user?.uid ?? "anon"}_${Date.now()}`,
        senderId: user?.uid ?? "anonymous",
        senderName: user?.displayName ?? "익명",
        channel: resolvedChannel,
        content: trimmed,
        ...(targetId && { targetId }),
        timestamp: Date.now(),
      };

      const sendChat = useNetworkStore.getState().sendChat;

      if (resolvedChannel === "whisper" && targetId && user) {
        if (sendChat) {
          sendChat(message);
        } else {
          sendDirectMessage(user.uid, user.displayName ?? "익명", targetId, trimmed).catch(console.error);
        }
      } else if (sendChat) {
        sendChat(message);
      }

      useChatStore.getState().addMessage(message);
    },
    [user],
  );

  const sendDM = useCallback(
    (friendUid: string, content: string) => {
      const trimmed = content.trim();
      if (!trimmed || trimmed.length > MAX_MESSAGE_LENGTH || !user) return;

      sendDirectMessage(user.uid, user.displayName ?? "익명", friendUid, trimmed).catch(console.error);
    },
    [user],
  );

  return {
    messages,
    activeChannel,
    setActiveChannel,
    getMessagesByChannel,
    sendMessage,
    sendDM,
  };
};
