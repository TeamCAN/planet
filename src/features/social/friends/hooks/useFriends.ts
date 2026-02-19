import { useCallback } from "react";
import { useAsyncAction } from "@/shared/hooks/useAsyncAction";
import { useFriendStore } from "@/features/social/friends/stores/useFriendStore";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";
import * as friendService from "@/features/social/friends/services/friendService";
import type { FriendInfo, FriendRequest } from "@/features/social/friends/types";

export const useFriends = () => {
  const { loading, error, execute, reset } = useAsyncAction<FriendInfo[] | FriendRequest[] | void>();

  const friends = useFriendStore((state) => state.friends);
  const incomingRequests = useFriendStore((state) => state.incomingRequests);
  const setFriends = useFriendStore((state) => state.setFriends);
  const setIncomingRequests = useFriendStore((state) => state.setIncomingRequests);

  const user = useAuthStore((state) => state.user);
  const localName = useNameTagStore((state) => state.localName);

  const loadFriends = useCallback(
    () =>
      execute(async () => {
        if (!user) return [];
        const list = await friendService.getFriendList(user.uid);
        setFriends(list);
        return list;
      }),
    [user, execute, setFriends],
  );

  const loadRequests = useCallback(
    () =>
      execute(async () => {
        if (!user) return [];
        const list = await friendService.getIncomingRequests(user.uid);
        setIncomingRequests(list);
        return list;
      }),
    [user, execute, setIncomingRequests],
  );

  const sendRequest = useCallback(
    (toUid: string) =>
      execute(async () => {
        if (!user) return;
        await friendService.sendRequest(user.uid, localName, toUid);
      }),
    [user, localName, execute],
  );

  const acceptRequest = useCallback(
    (fromUid: string, fromName: string) =>
      execute(async () => {
        if (!user) return;
        await friendService.acceptRequest(user.uid, localName, fromUid, fromName);
        const list = await friendService.getFriendList(user.uid);
        setFriends(list);
        const requests = await friendService.getIncomingRequests(user.uid);
        setIncomingRequests(requests);
      }),
    [user, execute, setFriends, setIncomingRequests],
  );

  const rejectRequest = useCallback(
    (fromUid: string) =>
      execute(async () => {
        if (!user) return;
        await friendService.rejectRequest(user.uid, fromUid);
        const requests = await friendService.getIncomingRequests(user.uid);
        setIncomingRequests(requests);
      }),
    [user, execute, setIncomingRequests],
  );

  const removeFriend = useCallback(
    (friendUid: string) =>
      execute(async () => {
        if (!user) return;
        await friendService.removeFriend(user.uid, friendUid);
        const list = await friendService.getFriendList(user.uid);
        setFriends(list);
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
