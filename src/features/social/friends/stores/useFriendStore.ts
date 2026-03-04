import { create } from "zustand";
import type { FriendInfo, FriendRequest } from "@/features/social/friends/types";

interface FriendState {
  friends: FriendInfo[];
  incomingRequests: FriendRequest[];
  setFriends: (friends: FriendInfo[]) => void;
  setIncomingRequests: (requests: FriendRequest[]) => void;
  addFriend: (friend: FriendInfo) => void;
  removeFriend: (uid: string) => void;
  removeRequest: (fromUid: string) => void;
}

export const useFriendStore = create<FriendState>((set) => ({
  friends: [],
  incomingRequests: [],

  setFriends: (friends) => set({ friends }),

  setIncomingRequests: (requests) => set({ incomingRequests: requests }),

  addFriend: (friend) =>
    set((state) => ({ friends: [...state.friends, friend] })),

  removeFriend: (uid) =>
    set((state) => ({ friends: state.friends.filter((f) => f.uid !== uid) })),

  removeRequest: (fromUid) =>
    set((state) => ({
      incomingRequests: state.incomingRequests.filter((r) => r.fromUid !== fromUid),
    })),
}));
