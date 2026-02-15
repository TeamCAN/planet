import { useCallback, useEffect, useRef } from "react";
import { useChatStore } from "@/features/social/chat/stores/useChatStore";
import { useNetworkStore } from "@/features/network/usePeerNetwork";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { useFriendStore } from "@/features/social/friends/stores/useFriendStore";
import {
  sendDirectMessage,
  subscribeToMessages,
} from "@/features/social/chat/services/directMessageService";
import { MAX_MESSAGE_LENGTH } from "@/features/social/chat/constants";
import type { ChatChannel, ChatMessage } from "@/features/social/chat/types";

export const useChat = () => {
  const messages = useChatStore((state) => state.messages);
  const activeChannel = useChatStore((state) => state.activeChannel);
  const setActiveChannel = useChatStore((state) => state.setActiveChannel);
  const getMessagesByChannel = useChatStore((state) => state.getMessagesByChannel);

  const user = useAuthStore((state) => state.user);
  const friends = useFriendStore((state) => state.friends);

  // 친구별 DM 구독 관리
  const unsubscribesRef = useRef<Map<string, () => void>>(new Map());
  const processedIdsRef = useRef<Set<string>>(new Set());

  // 친구 목록 변경 시 증분 구독 관리 (추가/삭제된 친구만 처리)
  useEffect(() => {
    if (!user) {
      // 로그아웃 시 모든 구독 해제
      unsubscribesRef.current.forEach((unsub) => unsub());
      unsubscribesRef.current.clear();
      return;
    }

    const currentFriendUids = new Set(friends.map((f) => f.uid));
    const currentSubs = unsubscribesRef.current;

    // 삭제된 친구의 구독만 해제
    currentSubs.forEach((unsub, uid) => {
      if (!currentFriendUids.has(uid)) {
        unsub();
        currentSubs.delete(uid);
      }
    });

    // 새로 추가된 친구에 대해서만 구독
    friends.forEach((friend) => {
      if (currentSubs.has(friend.uid)) return;

      const unsub = subscribeToMessages(user.uid, friend.uid, (dmMessages) => {
        const addMessage = useChatStore.getState().addMessage;
        dmMessages.forEach((dm) => {
          if (processedIdsRef.current.has(dm.id)) return;
          processedIdsRef.current.add(dm.id);

          const chatMsg: ChatMessage = {
            id: `dm_${dm.id}`,
            senderId: dm.senderId,
            senderName: dm.senderName,
            channel: "whisper",
            content: dm.content,
            targetId: dm.senderId === user.uid ? friend.uid : user.uid,
            timestamp: dm.timestamp,
          };
          addMessage(chatMsg);
        });
      });
      currentSubs.set(friend.uid, unsub);
    });
  }, [user, friends]);

  // 언마운트 시에만 전체 구독 해제
  useEffect(() => {
    return () => {
      unsubscribesRef.current.forEach((unsub) => unsub());
      unsubscribesRef.current.clear();
    };
  }, []);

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

      // Firestore에 DM 전송 (구독이 자동으로 로컬 스토어에 추가함)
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
