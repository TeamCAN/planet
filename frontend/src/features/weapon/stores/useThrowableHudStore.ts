import { create } from "zustand";
import type { ThrowableId } from "@/features/weapon/throwableDefs";
import { THROWABLE_DEFS } from "@/features/weapon/throwableDefs";

interface ThrowableHudState {
  throwableId: ThrowableId;
  label: string;
  carryCount: number;
  maxCarryCount: number;
  isCooking: boolean;
  cookStartedAt: number;
  fuseTimeMs: number;
  cookMaxMs: number;
  setSnapshot: (snapshot: Omit<ThrowableHudState, "setSnapshot" | "reset">) => void;
  reset: () => void;
}

const initialThrowableHudSnapshot = {
  throwableId: "FRAG_GRENADE" as ThrowableId,
  label: THROWABLE_DEFS.FRAG_GRENADE.label,
  carryCount: THROWABLE_DEFS.FRAG_GRENADE.maxCarryCount,
  maxCarryCount: THROWABLE_DEFS.FRAG_GRENADE.maxCarryCount,
  isCooking: false,
  cookStartedAt: 0,
  fuseTimeMs: THROWABLE_DEFS.FRAG_GRENADE.fuseTimeMs,
  cookMaxMs: THROWABLE_DEFS.FRAG_GRENADE.cookMaxMs,
};

export const useThrowableHudStore = create<ThrowableHudState>((set) => ({
  ...initialThrowableHudSnapshot,
  setSnapshot: (snapshot) => set(snapshot),
  reset: () => set(initialThrowableHudSnapshot),
}));
