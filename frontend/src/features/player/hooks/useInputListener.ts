import { useKeyboardControls } from "@react-three/drei";
import { useEffect } from "react";
import { useCharacterInputStore } from "@/features/player/stores/useCharacterInputStore";
import type { KeyboardControlType } from "@/global/constants";
import { emptyMovement, progressionBlocksInput } from '@/features/progression/progressionInput';

// Subscribes to drei's keyboard controls and forwards raw key states into the
// character input store so gameplay systems can read them each frame.
export const useInputListener = (enabled = true) => {
  const [subscribe, _get] = useKeyboardControls<KeyboardControlType>();
  const setInputs = useCharacterInputStore((state) => state.setInputs);

  useEffect(() => {
    if (!enabled) return;

    // Push every keyboard state change into the store; unsubscribe on unmount.
    const unsubscribe = subscribe((state) => {
      setInputs(progressionBlocksInput() ? emptyMovement : state as unknown as Parameters<typeof setInputs>[0]);
    });

    return unsubscribe;
  }, [enabled, subscribe, setInputs]);
};
