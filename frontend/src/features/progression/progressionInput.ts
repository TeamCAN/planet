import { useProgressionStore } from './useProgressionStore';
import { useCharacterInputStore } from '@/features/player/stores/useCharacterInputStore';
import { useWeaponInputStore } from '@/features/weapon/stores/useWeaponInputStore';
import { useThrowableInputStore } from '@/features/weapon/stores/useThrowableInputStore';

let suppressUntil = 0;
export const emptyMovement = { forward: false, backward: false, left: false, right: false, up: false, down: false, boost: false, prone: false };
export const progressionBlocksInput = () => useProgressionStore.getState().open || performance.now() < suppressUntil;
export function releaseProgressionInput() {
  useCharacterInputStore.getState().setInputs(emptyMovement);
  useWeaponInputStore.getState().release();
  useThrowableInputStore.getState().releaseThrow();
}
export function closeProgression() {
  suppressUntil = performance.now() + 200;
  releaseProgressionInput();
  useProgressionStore.setState({ open: false });
}
