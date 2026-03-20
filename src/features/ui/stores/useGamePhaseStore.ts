import { create } from "zustand";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";

export type GamePhase = "entry" | "playing";

export interface GuestInfo {
  guestId: string;
  guestName: string;
}

interface GamePhaseState {
  phase: GamePhase;
  isGuest: boolean;
  guestInfo: GuestInfo | null;
  enterAsGuest: () => void;
  enterAsUser: () => void;
  backToEntry: () => void;
}

export function generateGuestInfo(): GuestInfo {
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  const num = Math.floor(1000 + Math.random() * 9000);
  return {
    guestId: `guest_${id}`,
    guestName: `Guest_${num}`,
  };
}

export const useGamePhaseStore = create<GamePhaseState>((set) => ({
  phase: "entry",
  isGuest: false,
  guestInfo: null,

  enterAsGuest: () => {
    const guestInfo = generateGuestInfo();
    useNameTagStore.getState().setLocalName(guestInfo.guestName);
    set({ phase: "playing", isGuest: true, guestInfo });
  },

  enterAsUser: () => set({ phase: "playing", isGuest: false, guestInfo: null }),

  backToEntry: () => set({ phase: "entry", isGuest: false, guestInfo: null }),
}));
