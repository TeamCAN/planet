import { create } from "zustand";
import type { ChatMessage, ChatChannel } from "@/features/chat/types";
import { MAX_HISTORY_SIZE } from "@/features/chat/constants";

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

  addMessage: (message) =>
    set((state) => ({
      messages: [...state.messages, message].slice(-MAX_HISTORY_SIZE),
    })),

  setActiveChannel: (channel) => set({ activeChannel: channel }),

  getMessagesByChannel: (channel) =>
    get().messages.filter((m) => m.channel === channel),

  clearMessages: () => set({ messages: [] }),
}));
