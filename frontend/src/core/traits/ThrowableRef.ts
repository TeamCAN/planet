import { trait } from "koota";
import type { ThrowableId } from "@/features/weapon/throwableDefs";
import { THROWABLE_DEFS } from "@/features/weapon/throwableDefs";

export const ThrowableRef = trait(() => ({
  currentThrowableId: "FRAG_GRENADE" as ThrowableId,
  carryCount: THROWABLE_DEFS.FRAG_GRENADE.maxCarryCount,
  isCooking: false,
  cookStartedAt: 0,
  throwHeld: false,
  throwPressedThisFrame: false,
  throwReleasedThisFrame: false,
  throwPressSeq: 0,
  throwReleaseSeq: 0,
  lastConsumedThrowPressSeq: 0,
  lastConsumedThrowReleaseSeq: 0,
  throwSequence: 0,
}));
