import { create } from 'zustand';
import type { CharacterInputState } from '@/features/player/types';

type Movement = Pick<CharacterInputState, 'forward' | 'backward' | 'left' | 'right' | 'up' | 'down' | 'boost' | 'prone'>;

export const emptyTouchMovement: Movement = {
  forward: false, backward: false, left: false, right: false,
  up: false, down: false, boost: false, prone: false,
};

interface TouchInputState extends Movement {
  blinkRequested: boolean;
  requestBlink: () => void;
  consumeBlink: () => boolean;
  setMovement: (movement: Partial<Movement>) => void;
  reset: () => void;
}

export const useTouchInputStore = create<TouchInputState>((set, get) => ({
  ...emptyTouchMovement,
  blinkRequested: false,
  requestBlink: () => set({ blinkRequested: true }),
  consumeBlink: () => {
    const requested = get().blinkRequested;
    if (requested) set({ blinkRequested: false });
    return requested;
  },
  setMovement: (movement) => set(movement),
  reset: () => set({ ...emptyTouchMovement, blinkRequested: false }),
}));
