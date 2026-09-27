import { useKeyboardControls } from "@react-three/drei";
import { useEffect, useRef } from "react";
import { useCharacterInputStore } from "@/features/player/stores/useCharacterInputStore";
import type { KeyboardControlType } from "@/global/constants";
import { emptyMovement, progressionBlocksInput } from '@/features/progression/progressionInput';
import { useTouchInputStore } from '@/features/player/stores/useTouchInputStore';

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
    const pushInputs = () => {
      if (!activeRef.current || progressionBlocksInput()) {
        setInputs(emptyMovement);
        return;
      }
      const keyboard = get();
      const touch = useTouchInputStore.getState();
      setInputs(Object.fromEntries(Object.keys(emptyMovement).map((key) => [
        key, Boolean(keyboard[key as KeyboardControlType] || touch[key as keyof typeof emptyMovement]),
      ])));
    };
    // Push every keyboard state change into the store; unsubscribe on unmount.
    const unsubscribe = subscribe(pushInputs);
    const unsubscribeTouch = useTouchInputStore.subscribe(pushInputs);

    return () => { unsubscribe(); unsubscribeTouch(); };
  }, [subscribe, get, setInputs]);

  useEffect(() => {
    if (active) {
      const keyboard = get();
      const touch = useTouchInputStore.getState();
      setInputs(progressionBlocksInput() ? emptyMovement : Object.fromEntries(Object.keys(emptyMovement).map((key) => [
        key, Boolean(keyboard[key as KeyboardControlType] || touch[key as keyof typeof emptyMovement]),
      ])));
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
