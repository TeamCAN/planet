import type { World } from "koota";
import { progressionBlocksInput } from '@/features/progression/progressionInput';
import { IsPlayer } from "@/core/traits/IsPlayer";
import { ThrowableRef } from "@/core/traits/ThrowableRef";
import { useThrowableInputStore } from "@/features/weapon/stores/useThrowableInputStore";

export function updateThrowableInputSystem(world: World) {
  const input = useThrowableInputStore.getState();

  world.query(IsPlayer, ThrowableRef).updateEach(([, throwable]) => {
    throwable.throwHeld = input.throwHeld;
    throwable.throwPressedThisFrame = input.throwPressSeq !== throwable.lastConsumedThrowPressSeq;
    throwable.throwReleasedThisFrame = input.throwReleaseSeq !== throwable.lastConsumedThrowReleaseSeq;

    if (throwable.throwPressedThisFrame) throwable.lastConsumedThrowPressSeq = input.throwPressSeq;
    if (throwable.throwReleasedThisFrame) throwable.lastConsumedThrowReleaseSeq = input.throwReleaseSeq;
    if (progressionBlocksInput()) {
      throwable.throwHeld = false; throwable.throwPressedThisFrame = false; throwable.throwReleasedThisFrame = false;
      throwable.isCooking = false; throwable.cookStartedAt = 0;
    }
  });
}
