import { useEffect } from 'react';
import { useCharacterInputStore } from '@/features/player/stores/useCharacterInputStore';
import { emptyMovement } from '@/features/progression/progressionInput';
import { listenToMovementInput } from '@/features/player/movementInput';

export const useInputListener = (active = true) => {
  useEffect(() => {
    const setInputs = useCharacterInputStore.getState().setInputs;
    if (!active) {
      setInputs(emptyMovement);
      return;
    }
    return listenToMovementInput(setInputs, true);
  }, [active]);
};
