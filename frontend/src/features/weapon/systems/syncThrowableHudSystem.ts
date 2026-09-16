import type { World } from "koota";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { ThrowableRef } from "@/core/traits/ThrowableRef";
import { THROWABLE_DEFS } from "@/features/weapon/throwableDefs";
import { useThrowableHudStore } from "@/features/weapon/stores/useThrowableHudStore";

export function syncThrowableHudSystem(world: World) {
  world.query(IsPlayer, ThrowableRef).updateEach(([, throwable]) => {
    const def = THROWABLE_DEFS[throwable.currentThrowableId];
    useThrowableHudStore.getState().setSnapshot({
      throwableId: throwable.currentThrowableId,
      label: def.label,
      carryCount: throwable.carryCount,
      maxCarryCount: def.maxCarryCount,
      isCooking: throwable.isCooking,
      cookStartedAt: throwable.cookStartedAt,
      fuseTimeMs: def.fuseTimeMs,
      cookMaxMs: def.cookMaxMs,
    });
  });
}
