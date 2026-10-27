import { markPoseInput } from '@/global/utils/poseTelemetry';
import { isCpuFrameProfilerActive } from '@/global/utils/cpuFrameProfiler';
import { create } from "zustand";
import { type CharacterInputState } from "@/features/player/types";

// Zustand store holding the current keyboard input state for the local player character.
export const useCharacterInputStore = create<CharacterInputState>((set) => ({
  forward: false,
  backward: false,
  left: false,
  right: false,
  up: false,
  down: false,
  boost: false,
  prone: false,
  setInputs: (inputs) => set((state) => {
    if (isCpuFrameProfilerActive() && Object.entries(inputs).some(([key, value]) => state[key as keyof CharacterInputState] !== value)) markPoseInput('move');
    return { ...state, ...inputs };
  }),
}));
