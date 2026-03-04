import { useKeyboardControls } from "@react-three/drei";
import { useEffect } from "react";
import { useCharacterInputStore } from "@/features/player/stores/useCharacterInputStore";
import type { KeyboardControlType } from "@/global/constants";

export const useInputListener = () => {
  try{
    const [subscribe, _get] = useKeyboardControls<KeyboardControlType>();
    const setInputs = useCharacterInputStore((state) => state.setInputs);
  
    useEffect(() => {
      const unsubscribe = subscribe((state) => {
        setInputs(state as unknown as Parameters<typeof setInputs>[0]);
      });
  
      return unsubscribe;
    }, [subscribe, setInputs]);
  }
  catch(e) { }
};
