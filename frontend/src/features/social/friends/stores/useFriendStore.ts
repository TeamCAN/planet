import { create } from "zustand";
import type { FriendInfo, FriendRequest } from "@/features/social/friends/types";

// Zustand store shape for the current user's friends and incoming requests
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

  // Adds a single friend to the local list (e.g. after accepting a request)
  addFriend: (friend) =>
    set((state) => ({ friends: [...state.friends, friend] })),

  // Removes a friend from the local list by uid
  removeFriend: (uid) =>
    set((state) => ({ friends: state.friends.filter((f) => f.uid !== uid) })),

  // Removes an incoming request from the local list by sender uid
  removeRequest: (fromUid) =>
    set((state) => ({
      incomingRequests: state.incomingRequests.filter((r) => r.fromUid !== fromUid),
    })),
}));
