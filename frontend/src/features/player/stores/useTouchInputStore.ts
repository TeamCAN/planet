import { create } from 'zustand';
import type { CharacterInputState } from '@/features/player/types';

type Movement = Pick<CharacterInputState, 'forward' | 'backward' | 'left' | 'right' | 'up' | 'down' | 'boost' | 'prone'>;

export const emptyTouchMovement: Movement = {
  forward: false, backward: false, left: false, right: false,
  up: false, down: false, boost: false, prone: false,
};

interface TouchInputState extends Movement {
  setMovement: (movement: Partial<Movement>) => void;
  reset: () => void;
}

export const useTouchInputStore = create<TouchInputState>((set) => ({
  ...emptyTouchMovement,
  setMovement: (movement) => set(movement),
  reset: () => set(emptyTouchMovement),
}));
