import { create } from "zustand";
import type { WeaponId } from "@/features/weapon/weaponDefs";

interface WeaponInputState {
  triggerHeld: boolean;
  aimHeld: boolean;
  triggerPressSeq: number;
  reloadPressSeq: number;
  switchWeaponRequestSeq: number;
  switchWeaponRequestId: WeaponId;
  setTriggerHeld: (held: boolean) => void;
  setAimHeld: (held: boolean) => void;
  pressTrigger: () => void;
  pressReload: () => void;
  requestWeaponSwitch: (weaponId: WeaponId) => void;
  release: () => void;
  reset: () => void;
}

export const useWeaponInputStore = create<WeaponInputState>((set) => ({
  triggerHeld: false,
  aimHeld: false,
  triggerPressSeq: 0,
  reloadPressSeq: 0,
  switchWeaponRequestSeq: 0,
  switchWeaponRequestId: "RIFLE",
  setTriggerHeld: (triggerHeld) => set({ triggerHeld }),
  setAimHeld: (aimHeld) => set({ aimHeld }),
  pressTrigger: () => set((state) => ({ triggerPressSeq: state.triggerPressSeq + 1, triggerHeld: true })),
  pressReload: () => set((state) => ({ reloadPressSeq: state.reloadPressSeq + 1 })),
  requestWeaponSwitch: (switchWeaponRequestId) => set((state) => ({
    switchWeaponRequestId,
    switchWeaponRequestSeq: state.switchWeaponRequestSeq + 1,
  })),
  release: () => set({ triggerHeld: false, aimHeld: false }),
  reset: () => set({
    triggerHeld: false,
    aimHeld: false,
    triggerPressSeq: 0,
    reloadPressSeq: 0,
    switchWeaponRequestSeq: 0,
    switchWeaponRequestId: "RIFLE",
  }),
}));
