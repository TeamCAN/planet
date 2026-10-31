import { sound } from '@/features/audio/sound';
import { pendingPlayerDamages } from "@/features/network/networkEventQueue";
import { usePlayerDeathStore } from "@/features/player/death/stores/usePlayerDeathStore";
import { MAX_PLAYER_HEALTH, usePlayerStatsStore } from "@/features/player/stores/usePlayerStatsStore";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { useRemoteSnowballStore } from "@/features/snowball/stores/useRemoteSnowballStore";
import { remoteNetworkSnowballs } from "@/features/player/remotePlayerRegistry";
import { pendingRemoteSnowballs } from "@/features/network/networkEventQueue";
import { useKillFeedStore } from "@/features/killFeed/stores/useKillFeedStore";
import { useCrackStackStore } from "@/features/snowball/stores/useCrackStackStore";
import type { World } from 'koota';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { getDamageDirection, isRearDamageDirection } from '../damage/damageDirection';
import { useDamageFeedbackStore } from '../damage/useDamageFeedbackStore';
import { useCameraStore } from '@/features/camera/stores/useCameraStore';
import { Quaternion } from 'three';
import { usePlayerHitStore } from '../damage/usePlayerHitStore';

const damageCameraRotation = new Quaternion();

// The dedicated server owns contact damage and resulting health.
export function processPlayerDamageSystem(world?: World) {
  const events = pendingPlayerDamages.splice(0);
  for (const { playerId, hp, damage, initialSync, maxHealth = 100, healthRevision, killerId, sourcePosition, damageKind } of events) {
    // 스냅샷으로 들어온 사망 상태는 방금 일어난 킬이 아니다.
    const reportKill = (previousRevision: number) => {
      if (hp === 0 && !initialSync && playerId && typeof killerId === "string"
        && (healthRevision === undefined || healthRevision < 0 || healthRevision > previousRevision)) {
        useKillFeedStore.getState().push(killerId, playerId);
      }
    };
    if (playerId && playerId !== useNetworkStore.getState().playerId) {
      if (!Number.isFinite(hp) || hp < 0 || hp > MAX_PLAYER_HEALTH) continue;
      const previousRevision = useRemotePlayerStore.getState().remoteHealth[playerId]?.revision ?? -1;
      if (healthRevision !== undefined && healthRevision < previousRevision) continue;
      useRemotePlayerStore.getState().updateRemoteHealth(playerId, hp, healthRevision ?? 0);
      const hitStore = usePlayerHitStore.getState();
      if (hp === 0 || initialSync || damage === 0) hitStore.remove(playerId);
      else if (useSceneStore.getState().currentScene === 'EMBER_PLANET'
        && Number.isFinite(damage) && damage > 0
        && !(healthRevision !== undefined && healthRevision >= 0 && healthRevision === previousRevision)) {
        const transform = useRemotePlayerStore.getState().remotePlayers[playerId];
        if (transform?.scene === 'EMBER_PLANET' && damageKind !== 'BLEED' && damageKind !== 'ENVIRONMENT') {
          const direction = damageKind ? getDamageDirection(sourcePosition, transform.position, transform.position) : null;
          hitStore.push(playerId, direction, damage);
        }
      }
      reportKill(previousRevision);
      if (hp === 0) {
        useCrackStackStore.getState().clear(playerId);
        useRemoteSnowballStore.getState().removeSnowball(playerId);
        remoteNetworkSnowballs.delete(playerId);
        pendingRemoteSnowballs.delete(playerId);
      }
      continue;
    }
    if (!Number.isFinite(maxHealth) || maxHealth < 100 || maxHealth > MAX_PLAYER_HEALTH || !Number.isFinite(hp) || hp < 0 || hp > maxHealth) continue;
    const previousRevision = usePlayerStatsStore.getState().serverHealthRevision;
    if (healthRevision !== undefined && healthRevision >= 0 && healthRevision < previousRevision) continue;
    usePlayerStatsStore.setState({ health: hp, maxHealth,
      serverHealthRevision: healthRevision !== undefined && healthRevision >= 0 ? healthRevision : previousRevision });
    reportKill(previousRevision);
    if (hp === 0 || initialSync || (damage === 0 && hp === maxHealth)) {
      useDamageFeedbackStore.getState().clear();
      usePlayerHitStore.getState().remove(playerId ?? useNetworkStore.getState().playerId ?? "local");
    } else if (world && useSceneStore.getState().currentScene === 'EMBER_PLANET'
      && usePlayerDeathStore.getState().status === 'alive' && Number.isFinite(damage) && damage > 0
      && !(healthRevision !== undefined && healthRevision >= 0 && healthRevision === previousRevision)) {
      if (damageKind !== 'BLEED' && damageKind !== 'ENVIRONMENT') {
        void sound.play('playerHit', { volume: 0.8 });
      }
      world.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
        const direction = damageKind === 'BLEED' || damageKind === 'ENVIRONMENT'
          ? null : getDamageDirection(sourcePosition, character.position, character.up);
        if (damageKind !== 'BLEED' && damageKind !== 'ENVIRONMENT') {
          usePlayerHitStore.getState().push(playerId ?? useNetworkStore.getState().playerId ?? 'local',
            damageKind ? direction : null, damage);
        }
        const cameraState = useCameraStore.getState();
        const camera = cameraState.isDebugCamera
          ? cameraState.debugCameraRef ?? cameraState.basicCameraRef : cameraState.basicCameraRef;
        const rearHit = !!direction && !!camera
          && isRearDamageDirection(direction, camera.getWorldQuaternion(damageCameraRotation), character.up);
        useDamageFeedbackStore.getState().push({ direction, damage, kind: damageKind ?? null, createdAt: performance.now() }, rearHit);
      });
    }
    if (hp === 0) {
      if (playerId) useCrackStackStore.getState().clear(playerId);
      usePlayerDeathStore.getState().triggerDeath("combat");
    }
    else if (damage === 0 && hp === maxHealth) {
      // A new membership can have fresh server health even when the old client died before disconnecting.
      if (initialSync && usePlayerDeathStore.getState().status === "dead") {
        usePlayerDeathStore.setState({ respawnPending: true });
      }
      usePlayerDeathStore.getState().approveRespawn();
    }
  }
}
