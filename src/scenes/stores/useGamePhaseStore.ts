import { create } from "zustand";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { signOut } from "@/features/accounts/auth/services/authService";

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
  const num = Math.floor(1000 + Math.random() * 9000);
  return {
    guestId: '',  // PeerJS 연결 후 usePeerNetwork에서 채워짐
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

    // 기존 Firebase 세션 해제
    const { isAuthenticated, clearUser } = useAuthStore.getState();
    if (isAuthenticated) {
      clearUser();                      // Zustand 즉시 초기화
      signOut().catch(console.error);   // Firebase 세션 비동기 해제
    }

    set({ phase: "playing", isGuest: true, guestInfo });
  },

  enterAsUser: () => set({ phase: "playing", isGuest: false, guestInfo: null }),

  backToEntry: () => set({ phase: "entry", isGuest: false, guestInfo: null }),
}));
