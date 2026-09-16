import { useKeyboardControls } from "@react-three/drei";
import { useEffect, useRef } from "react";
import { useCharacterInputStore } from "@/features/player/stores/useCharacterInputStore";
import type { KeyboardControlType } from "@/global/constants";
import { emptyMovement, progressionBlocksInput } from '@/features/progression/progressionInput';

// Subscribes to drei's keyboard controls and forwards raw key states into the
// character input store so gameplay systems can read them each frame.
export const useInputListener = (active = true) => {
  const [subscribe, get] = useKeyboardControls<KeyboardControlType>();
  const setInputs = useCharacterInputStore((state) => state.setInputs);
  const activeRef = useRef(active);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    // Push every keyboard state change into the store; unsubscribe on unmount.
    const unsubscribe = subscribe((state) => {
      if (!activeRef.current) return;
      setInputs(progressionBlocksInput() ? emptyMovement : state as unknown as Parameters<typeof setInputs>[0]);
    });

    return unsubscribe;
  }, [subscribe, setInputs]);

  useEffect(() => {
    if (active) {
      setInputs(progressionBlocksInput() ? emptyMovement : get() as unknown as Parameters<typeof setInputs>[0]);
      return;
    }
    setInputs({
      forward: false,
      backward: false,
      left: false,
      right: false,
      up: false,
      down: false,
      boost: false,
      prone: false,
    });
  }, [active, get, setInputs]);
};
