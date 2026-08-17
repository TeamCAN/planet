import type { World } from "koota";
import { HitscanHit } from "@/core/events/HitscanHit";
import { TargetDummyRef } from "@/core/traits/TargetDummyRef";

const TARGET_FLASH_MS = 140;

export function processHitscanFeedback(world: World) {
  const now = performance.now();

  world.query(HitscanHit).updateEach(([hit], hitEntity) => {
    if (!hit.targetProcessed && hit.targetKind === "targetDummy" && hit.targetId) {
      world.query(TargetDummyRef).updateEach(([target]) => {
        if (target.id !== hit.targetId) return;
        target.flashUntil = now + TARGET_FLASH_MS;
        target.lastHitAt = now;
      });
      hit.targetProcessed = true;
    }

    hit.ownerProcessed = true;
    if (hit.ownerProcessed && hit.targetProcessed) hitEntity.destroy();
  });
}
