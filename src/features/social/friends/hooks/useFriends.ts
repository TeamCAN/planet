import { useCallback } from "react";
import { useAsyncAction } from "@/shared/hooks/useAsyncAction";
import { useFriendStore } from "@/features/social/friends/stores/useFriendStore";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import * as friendService from "@/features/social/friends/services/friendService";
import * as userService from "@/features/accounts/user/services/userService";
import type { FriendInfo, FriendRequest } from "@/features/social/friends/types";

// uid 목록 → users 컬렉션에서 최신 displayName 조회
const enrichFriendList = async (list: { uid: string; addedAt: number }[]): Promise<FriendInfo[]> =>
  Promise.all(
    list.map(async (f) => {
      const profile = await userService.getProfile(f.uid);
      return { uid: f.uid, addedAt: f.addedAt, displayName: profile?.displayName?.trim() || f.uid.slice(0, 8) };
    }),
  );

const enrichRequestList = async (list: { fromUid: string; sentAt: number }[]): Promise<FriendRequest[]> =>
  Promise.all(
    list.map(async (req) => {
      const profile = await userService.getProfile(req.fromUid);
      return { fromUid: req.fromUid, sentAt: req.sentAt, fromName: profile?.displayName?.trim() || req.fromUid.slice(0, 8) };
    }),
  );

export const useFriends = () => {
  const { loading, error, execute, reset } = useAsyncAction<FriendInfo[] | FriendRequest[] | void>();

  const friends = useFriendStore((state) => state.friends);
  const incomingRequests = useFriendStore((state) => state.incomingRequests);
  const setFriends = useFriendStore((state) => state.setFriends);
  const setIncomingRequests = useFriendStore((state) => state.setIncomingRequests);

  const user = useAuthStore((state) => state.user);

  const loadFriends = useCallback(
    () =>
      execute(async () => {
        if (!user) return [];
        const list = await friendService.getFriendList(user.uid);
        const enriched = await enrichFriendList(list);
        setFriends(enriched);
        return enriched;
      }),
    [user, execute, setFriends],
  );

  const loadRequests = useCallback(
    () =>
      execute(async () => {
        if (!user) return [];
        const list = await friendService.getIncomingRequests(user.uid);
        const enriched = await enrichRequestList(list);
        setIncomingRequests(enriched);
        return enriched;
      }),
    [user, execute, setIncomingRequests],
  );

  const sendRequest = useCallback(
    (toUid: string) =>
      execute(async () => {
        if (!user) return;
        await friendService.sendRequest(user.uid, toUid);
      }),
    [user, execute],
  );

  const acceptRequest = useCallback(
    (fromUid: string) =>
      execute(async () => {
        if (!user) return;
        await friendService.acceptRequest(user.uid, fromUid);
        const [list, requests] = await Promise.all([
          friendService.getFriendList(user.uid),
          friendService.getIncomingRequests(user.uid),
        ]);
        const [enrichedFriends, enrichedRequests] = await Promise.all([
          enrichFriendList(list),
          enrichRequestList(requests),
        ]);
        setFriends(enrichedFriends);
        setIncomingRequests(enrichedRequests);
      }),
    [user, execute, setFriends, setIncomingRequests],
  );

  const rejectRequest = useCallback(
    (fromUid: string) =>
      execute(async () => {
        if (!user) return;
        await friendService.rejectRequest(user.uid, fromUid);
        const list = await friendService.getIncomingRequests(user.uid);
        const enriched = await enrichRequestList(list);
        setIncomingRequests(enriched);
      }),
    [user, execute, setIncomingRequests],
  );

  const removeFriend = useCallback(
    (friendUid: string) =>
      execute(async () => {
        if (!user) return;
        await friendService.removeFriend(user.uid, friendUid);
        const list = await friendService.getFriendList(user.uid);
        const enriched = await enrichFriendList(list);
        setFriends(enriched);
      }),
    [user, execute, setFriends],
  );

  return {
    friends,
    incomingRequests,
    loading,
    error,
    loadFriends,
    loadRequests,
    sendRequest,
    acceptRequest,
    rejectRequest,
    removeFriend,
    reset,
  };
};
