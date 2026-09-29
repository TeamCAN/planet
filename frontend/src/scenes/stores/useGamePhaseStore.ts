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
  enterAsGuest: (name?: string) => void;
  restoreGuest: (uid: string, phase?: GamePhase) => void;
  setGuestName: (name: string) => void;
  enterAsUser: () => void;
  backToEntry: () => void;
  leaveGuest: () => Promise<void>;
}

const guestStorageKey = "planet.guest-identity.v1";
const lastGuestNameKey = "planet.last-guest-nickname.v1";

export function getLastGuestNickname(): string {
  return localStorage.getItem(lastGuestNameKey)?.trim() || "Geust_0000";
}

function saveLastGuestNickname(name: string) {
  if (name.trim()) localStorage.setItem(lastGuestNameKey, name.trim());
}

function saveGuestInfo(info: GuestInfo) {
  if (info.guestId) localStorage.setItem(guestStorageKey, JSON.stringify(info));
}

function loadGuestInfo(uid: string): GuestInfo | null {
  try {
    const saved = JSON.parse(localStorage.getItem(guestStorageKey) ?? "null") as Partial<GuestInfo> | null;
    return saved?.guestId === uid && typeof saved.guestName === "string" && saved.guestName.trim()
      ? { guestId: uid, guestName: saved.guestName.trim() }
      : null;
  } catch {
    return null;
  }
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

  enterAsGuest: (name) => {
    const anonymousUser = auth.currentUser?.isAnonymous ? auth.currentUser : null;
    if (anonymousUser) {
      useGamePhaseStore.getState().restoreGuest(anonymousUser.uid);
      if (name) useGamePhaseStore.getState().setGuestName(name);
      return;
    }

    const guestInfo = generateGuestInfo();
    if (name) guestInfo.guestName = name.trim();
    saveLastGuestNickname(guestInfo.guestName);
    useNameTagStore.getState().setLocalName(guestInfo.guestName);

    // 로그인 상태에서 게스트로 전환하면 백엔드 세션을 함께 해제한다.
    const { isAuthenticated, clearUser } = useAuthStore.getState();
    if (isAuthenticated) {
      clearUser();
      signOut().catch(console.error);
    }

    set({ phase: "playing", isGuest: true, guestInfo });
    useAuthStore.getState().setGuest(true);

    // 멀티플레이(REST/Socket.IO)는 Firebase uid를 요구하므로, 게스트도 익명 로그인으로
    // 실제 uid를 발급받아야 세션 생성/참가가 동작한다. 발급 전까지는 guestId가 비어있다.
    signInAnonymously(auth)
      .then(({ user }) => {
        set((state) => {
          if (!state.isGuest || !state.guestInfo) return state;
          const updated = { ...state.guestInfo, guestId: user.uid };
          saveGuestInfo(updated);
          return { guestInfo: updated };
        });
      })
      .catch((error) => console.error("[Guest] 익명 로그인 실패", error));
  },

  restoreGuest: (uid, phase = "playing") => {
    const current = useGamePhaseStore.getState().guestInfo;
    const guestInfo = current && (!current.guestId || current.guestId === uid)
      ? { ...current, guestId: uid }
      : loadGuestInfo(uid) ?? { ...generateGuestInfo(), guestId: uid };
    saveGuestInfo(guestInfo);
    useNameTagStore.getState().setLocalName(guestInfo.guestName);
    set({ phase, isGuest: true, guestInfo });
    useAuthStore.getState().setGuest(true);
  },

  setGuestName: (name) => {
    const guestInfo = useGamePhaseStore.getState().guestInfo;
    if (!guestInfo) return;
    const updated = { ...guestInfo, guestName: name.trim() };
    saveGuestInfo(updated);
    saveLastGuestNickname(updated.guestName);
    useNameTagStore.getState().setLocalName(updated.guestName);
    set({ guestInfo: updated });
  },

  enterAsUser: () => {
    localStorage.removeItem(guestStorageKey);
    set({ phase: "playing", isGuest: false, guestInfo: null });
    useAuthStore.getState().setGuest(false);
  },

  backToEntry: () => {
    // Returning to Entry keeps the anonymous session available for the next guest entry.
    set({ phase: "entry" });
  },

  leaveGuest: async () => {
    const guestName = useGamePhaseStore.getState().guestInfo?.guestName;
    if (guestName) saveLastGuestNickname(guestName);
    try {
      await signOut();
    } finally {
      localStorage.removeItem(guestStorageKey);
      set({ phase: "entry", isGuest: false, guestInfo: null });
      useAuthStore.getState().setGuest(false);
    }
  },
}));
