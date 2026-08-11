import { useCallback, useEffect, useRef } from "react";
import { useChatStore } from "@/features/social/chat/stores/useChatStore";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { useFriendStore } from "@/features/social/friends/stores/useFriendStore";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";
import {
  sendDirectMessage,
  subscribeToMessages,
} from "@/features/social/chat/services/directMessageService";
import { MAX_MESSAGE_LENGTH } from "@/features/social/chat/constants";
import type { ChatChannel, ChatMessage } from "@/features/social/chat/types";

// Hook that wires up chat state (global/team/whisper) with DM subscriptions,
// P2P sync, and message sending for the local user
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
          const key = `${friend.uid}:${dm.id}`;
          if (processedIdsRef.current.has(key)) return;
          processedIdsRef.current.add(key);

          // uid 기반 이름 매핑 — Firestore에 저장된 senderName 미사용
          const senderName =
            dm.senderId === user.uid
              ? useNameTagStore.getState().localName  // 내 메시지
              : friend.displayName;                   // 친구 메시지 (users 컬렉션 기준)

          const chatMsg: ChatMessage = {
            id: `dm_${dm.id}`,
            senderId: dm.senderId,
            senderName,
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
    const unsubscribes = unsubscribesRef.current;
    return () => {
      unsubscribes.forEach((unsub) => unsub());
      unsubscribes.clear();
    };
  }, []);

  // Sends a chat message: validates length, builds the message object,
  // then either syncs it over P2P or persists it as a DM, and appends it locally
  const sendMessage = useCallback(
    (content: string, channel?: ChatChannel, targetId?: string) => {
      const trimmed = content.trim();
      if (!trimmed || trimmed.length > MAX_MESSAGE_LENGTH) return;

      const resolvedChannel = channel ?? useChatStore.getState().activeChannel;
      const senderName = useNameTagStore.getState().localName;

      const message: ChatMessage = {
        id: `${user?.uid ?? "anon"}_${Date.now()}`,
        senderId: user?.uid ?? "anonymous",
        senderName,
        channel: resolvedChannel,
        content: trimmed,
        ...(targetId && { targetId }),
        timestamp: Date.now(),
      };

      const syncChat = useNetworkStore.getState().syncChat;

      if (resolvedChannel === "whisper" && targetId && user) {
        if (syncChat) {
          syncChat(message);
        } else {
          sendDirectMessage(user.uid, targetId, trimmed).catch(console.error);
        }
      } else if (syncChat) {
        syncChat(message);
      }

      useChatStore.getState().addMessage(message);
    },
    [user],
  );

  // Sends a direct message to a specific friend, bypassing the general channel logic
  const sendDM = useCallback(
    (friendUid: string, content: string) => {
      const trimmed = content.trim();
      if (!trimmed || trimmed.length > MAX_MESSAGE_LENGTH || !user) return;

      // uid만 저장 — 이름은 수신 시 users 컬렉션에서 매핑
      sendDirectMessage(user.uid, friendUid, trimmed).catch(console.error);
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
