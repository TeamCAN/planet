import { create } from "zustand";
import type { ChatMessage, ChatChannel } from "@/features/social/chat/types";
import { MAX_HISTORY_SIZE } from "@/features/social/chat/constants";

// Zustand store shape for chat messages and the currently active channel
interface ChatState {
  messages: ChatMessage[];
  activeChannel: ChatChannel;
  addMessage: (message: ChatMessage) => void;
  setActiveChannel: (channel: ChatChannel) => void;
  getMessagesByChannel: (channel: ChatChannel) => ChatMessage[];
  clearMessages: () => void;
}

export const useChatStore = create<ChatState>((set, get) => ({
  messages: [],
  activeChannel: "global",

  // Appends a message and trims history to the last MAX_HISTORY_SIZE entries
  addMessage: (message) =>
    set((state) => ({
      messages: [...state.messages, message].slice(-MAX_HISTORY_SIZE),
    })),

  setActiveChannel: (channel) => set({ activeChannel: channel }),

  // Returns only the messages belonging to the given channel
  getMessagesByChannel: (channel) =>
    get().messages.filter((m) => m.channel === channel),

  clearMessages: () => set({ messages: [] }),
}));
