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
  // 마지막으로 반영한 서버 스냅샷 번호. 새로 만들어진 플레이어는 -1이라 곧바로 서버 보유 수를 받는다.
  appliedStockVersion: -1,
}));
