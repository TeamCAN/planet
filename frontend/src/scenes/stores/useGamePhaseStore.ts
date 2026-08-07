import { create } from "zustand";
import { signInAnonymously } from "firebase/auth";
import { auth } from "@/db/firebase/config";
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
    guestId: '',  // 게스트 세션 식별자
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

    // 로그인 상태에서 게스트로 전환하면 백엔드 세션을 함께 해제한다.
    const { isAuthenticated, clearUser } = useAuthStore.getState();
    if (isAuthenticated) {
      clearUser();
      signOut().catch(console.error);
    }

    set({ phase: "playing", isGuest: true, guestInfo });

    // 멀티플레이(REST/Socket.IO)는 Firebase uid를 요구하므로, 게스트도 익명 로그인으로
    // 실제 uid를 발급받아야 세션 생성/참가가 동작한다. 발급 전까지는 guestId가 비어있다.
    signInAnonymously(auth)
      .then(({ user }) => {
        set((state) => state.guestInfo
          ? { guestInfo: { ...state.guestInfo, guestId: user.uid } }
          : state);
      })
      .catch((error) => console.error("[Guest] 익명 로그인 실패", error));
  },

  enterAsUser: () => set({ phase: "playing", isGuest: false, guestInfo: null }),

  backToEntry: () => {
    // 게스트의 익명 로그인 세션을 정리한다. 안 하면 다음 진입화면이 "이미 로그인됨"으로
    // 잘못 표시될 수 있다(Firebase Auth 관점에서 익명 사용자도 로그인 상태이므로).
    if (useGamePhaseStore.getState().isGuest) {
      signOut().catch(console.error);
    }
    set({ phase: "entry", isGuest: false, guestInfo: null });
  },
}));
