import { create } from "zustand";
import type { TimeState } from "../types";

interface TimeStore extends TimeState {
  setTime: (time: TimeState) => void;
}

export const useTimeStore = create<TimeStore>((set) => ({
  phase: "day",
  solarElevation: 1,
  orbitProgress: 0,
  isRising: false,
  setTime: (time) => set(time),
}));
