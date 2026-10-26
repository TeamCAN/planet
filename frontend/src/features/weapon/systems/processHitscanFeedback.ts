import { pendingHits } from "@/features/weapon/pendingHits";
import { pendingHitscanResults } from "@/features/network/networkEventQueue";
import type { World } from "koota";
import { HitscanHit, type HitscanTargetCandidate } from "@/core/events/HitscanHit";
import { TargetDummyRef } from "@/core/traits/TargetDummyRef";
import { addCameraShake, addFovPunch } from "@/features/camera/cameraInputBuffer";
import { sound } from "@/features/audio/sound";
import { getHitFeelSettings } from "@/features/weapon/hitFeelSettings";
import { getSecondaryWeaponDef } from "@/features/weapon/weaponDefs";
import { useWeaponFxStore } from "@/features/weapon/stores/useWeaponFxStore";

const TARGET_FLASH_MS = 140;

type HitFeelSettings = ReturnType<typeof getHitFeelSettings>;

function playHitscanImpactFeedback(hit: HitscanTargetCandidate, settings: HitFeelSettings, predicted = false, confirmed = false, killed = false) {
  const position = { x: hit.hitPosition.x, y: hit.hitPosition.y, z: hit.hitPosition.z };
  const normal = {
    x: -hit.hitDirection.x,
    y: -hit.hitDirection.y,
    z: -hit.hitDirection.z,
  };

  if (!predicted) useWeaponFxStore.getState().markHit(killed);
  if (!confirmed) useWeaponFxStore.getState().addImpact(position, {
    normal,
    weaponId: hit.weaponId,
    critical: !predicted,
    kind: "target",
  });
  if (predicted) return;
  // 광선 무기는 초당 수십 번 맞으므로 화면을 흔들지 않는다.
  if (!(hit.weaponId === "PISTOL" && getSecondaryWeaponDef().beam)) {
    addCameraShake(settings.shakeIntensity, settings.shakeMs);
    addFovPunch(settings.fovPunch, settings.fovRecovery);
  }
  void sound.play(hit.weaponId === "PISTOL" ? "weaponHitHeavy" : "weaponHitConfirm", {
    volume: hit.weaponId === "PISTOL" ? 0.75 : 0.55,
  });
}

function applyTargetDummyHitReaction(world: World, hit: HitscanTargetCandidate, now: number, settings: HitFeelSettings) {
  world.query(TargetDummyRef).updateEach(([target]) => {
    if (target.id !== hit.targetId) return;
    target.flashUntil = now + TARGET_FLASH_MS;
    target.lastHitAt = now;
    target.hitStopUntil = now + settings.hitStopMs;
    target.hitReactUntil = now + settings.hitStopMs + settings.reactMs;
    target.lastHitDirection = {
      x: hit.hitDirection.x,
      y: hit.hitDirection.y,
      z: hit.hitDirection.z,
    };
    target.lastHitWeaponId = hit.weaponId;
  });
}

export function processHitscanFeedback(world: World) {
  const now = performance.now();
  pendingHits.prune(now);
  for (const result of pendingHitscanResults.splice(0)) {
    const hit = pendingHits.resolve(result, now);
    if (!hit) continue;
    const settings = getHitFeelSettings(hit.weaponId);
    playHitscanImpactFeedback(hit, settings, false, true, result.killed);
  }

  world.query(HitscanHit).updateEach(([hit], hitEntity) => {
    if (!hit.targetProcessed && hit.targetKind === "targetDummy" && hit.targetId) {
      const settings = getHitFeelSettings(hit.weaponId);
      applyTargetDummyHitReaction(world, hit, now, settings);
      playHitscanImpactFeedback(hit, settings);
      hit.targetProcessed = true;
    } else if (!hit.targetProcessed && (hit.targetKind === "enemy" || hit.targetKind === "player") && hit.targetId) {
      const settings = getHitFeelSettings(hit.weaponId);
      playHitscanImpactFeedback(hit, settings, true);
      hit.targetProcessed = true;
    }

    hit.ownerProcessed = true;
    if (hit.ownerProcessed && hit.targetProcessed) hitEntity.destroy();
  });
}
