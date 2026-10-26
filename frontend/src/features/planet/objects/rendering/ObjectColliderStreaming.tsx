import { useWorld } from 'koota/react';
import { GrenadeRef } from '@/core/traits/GrenadeRef';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { registerStaticObjectQueries } from './staticObjectQueries';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { setColliderReadiness } from '@/global/utils/colliderReadiness';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import type { Collider } from '@dimforge/rapier3d-compat';
import { useSpawnStore } from '@/features/spawn/stores/useSpawnStore';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { COLLISION_GROUPS } from '@/global/constants';
import { ObjectColliderStream } from './objectColliderStream';
import {
  ObjectColliderRegistrationContext,
  ObjectCollidersReadyContext,
  type RegisterObjectColliders,
} from './ObjectColliderStreamingContext';
import { scheduleLoadingRetry } from '@/global/utils/loadingScheduler';
import { useBrokenObstacleStore } from '../stores/useBrokenObstacleStore';
import { useSnowballStore } from '@/features/snowball/stores/useSnowballStore';
import { snowballSettings } from '@/features/snowball/constants';
import { registerObstacleCollider, unregisterObstacleCollider } from './obstacleColliderRegistry';
import { ObstacleBreakVFX } from './ObstacleBreakVFX';
import { isCpuFrameProfilerActive, recordCpuSection, setCpuGauge } from '@/global/utils/cpuFrameProfiler';

// 재생성 위치에 로컬 플레이어/눈덩이가 겹쳐 있으면 이만큼 미룬 뒤 다시 확인한다
const RESPAWN_RETRY_MS = 2000;
const RESPAWN_CHECK_INTERVAL_MS = 500;

/** Owns fixed colliders in final world coordinates, independent of lobby visuals. */
export function ObjectColliderStreaming({ children, gameplayScene = 'PLANET' }: { children: ReactNode; gameplayScene?: 'PLANET' | 'EMBER_PLANET' }) {
  const { world } = useRapier();
  const ecsWorld = useWorld();
  const [ready, setReady] = useState(false);
  const stream = useMemo(() => new ObjectColliderStream<Collider>(
    (collider) => {
      unregisterObstacleCollider(collider.handle);
      if (collider.isValid()) world.removeCollider(collider, true);
    },
  ), [world]);
  useEffect(() => () => setColliderReadiness(world, stream, true), [world, stream]);
  const register = useCallback<RegisterObjectColliders>((definitions) => {
    setColliderReadiness(world, stream, false);
    const unregisterQueries = gameplayScene === 'EMBER_PLANET' ? registerStaticObjectQueries(world, definitions) : () => {};
    const unregisterStream = stream.register(
    definitions.map((definition) => ({
      id: definition.id,
      position: definition.position,
      radius: definition.radius,
      create: () => {
        const collider = world.createCollider(
          definition.descriptor().setCollisionGroups(COLLISION_GROUPS.OBSTACLE),
        );
        if (definition.id != null) registerObstacleCollider(collider.handle, definition.id);
        return collider;
      },
    })),
    );
    return () => { unregisterStream(); unregisterQueries(); };
  }, [stream, world, gameplayScene]);

  // 부서진 장애물 id를 스트림에 반영: 부서지면 콜라이더 제거, 복구되면 다시 로드 대상
  useEffect(() => {
    let previous: Readonly<Record<string, number>> = {};
    const apply = (brokenUntil: Readonly<Record<string, number>>) => {
      for (const id in brokenUntil) if (!(id in previous)) stream.setSuppressed(id, true);
      for (const id in previous) if (!(id in brokenUntil)) stream.setSuppressed(id, false);
      previous = brokenUntil;
    };
    apply(useBrokenObstacleStore.getState().brokenUntil);
    const unsubscribe = useBrokenObstacleStore.subscribe((state) => apply(state.brokenUntil));
    return () => {
      unsubscribe();
      for (const id in previous) stream.setSuppressed(id, false);
    };
  }, [stream]);

  const getObstacleBounds = useCallback((id: string) => stream.getBounds(id), [stream]);

  const settledAnchorRef = useRef<readonly [number, number, number] | null>(null);
  const lastRespawnCheckRef = useRef(0);
  const updateRespawns = useCallback(() => {
    const now = Date.now();
    if (now - lastRespawnCheckRef.current < RESPAWN_CHECK_INTERVAL_MS) return;
    lastRespawnCheckRef.current = now;
    const { brokenUntil, restoreObstacle, postponeRestore } = useBrokenObstacleStore.getState();
    const playerPosition = usePlayerStatsStore.getState().position;
    const snowballRadius = useSnowballStore.getState().radius;
    // 눈덩이는 플레이어 앞 (pushOffset + radius) 지점에 있으므로 그 범위까지 포함
    const clearance = snowballSettings.pushOffset + snowballRadius * 2 + 1;
    for (const id in brokenUntil) {
      if (brokenUntil[id] > now) continue;
      const bounds = stream.getBounds(id);
      const blocked = bounds != null && Math.hypot(
        bounds.position[0] - playerPosition[0],
        bounds.position[1] - playerPosition[1],
        bounds.position[2] - playerPosition[2],
      ) < bounds.radius + clearance;
      if (blocked) postponeRestore(id, now + RESPAWN_RETRY_MS);
      else restoreObstacle(id);
    }
  }, [stream]);

  const updateStream = useCallback(() => {
    const profiling = isCpuFrameProfilerActive();
    const startedAt = profiling ? performance.now() : 0;
    if (profiling) setCpuGauge('colliderRegistered', stream.size);
    try {
      const spawn = useSpawnStore.getState();
      const isGameplay = useSceneStore.getState().currentScene === gameplayScene;
      const preparingTpsSpawn = gameplayScene === 'EMBER_PLANET' && useLoadingStore.getState().playerSpawnStatus !== 'ready';
      let anchor = preparingTpsSpawn ? (spawn.colliderAnchor ?? spawn.landingPosition) : isGameplay
        ? usePlayerStatsStore.getState().position
        : spawn.landingPosition;
      if (gameplayScene === 'EMBER_PLANET' && !preparingTpsSpawn) {
        ecsWorld.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
          const position = character.rigidBody.translation();
          anchor = [position.x, position.y, position.z];
        });
      }
      if (!anchor || Math.hypot(...anchor) < 1) {
        setColliderReadiness(world, stream, false);
        setReady(false);
        return false;
      }
      const additionalAnchors: [number, number, number][] = [];
      if (gameplayScene === 'EMBER_PLANET') ecsWorld.query(GrenadeRef).updateEach(([grenade]) => {
        const position = grenade.rigidBody.translation();
        additionalAnchors.push([position.x, position.y, position.z]);
      });
      const nextReady = stream.update(anchor, undefined, additionalAnchors);
      if (profiling) {
        setCpuGauge('colliderCandidates', stream.stats.candidates);
        setCpuGauge('colliderActive', stream.stats.active);
        setCpuGauge('colliderSearches', stream.stats.searches);
      }
      if (nextReady) settledAnchorRef.current = [...anchor];
      const settledAnchor = settledAnchorRef.current;
      const insidePreparedArea = gameplayScene === 'EMBER_PLANET' && !preparingTpsSpawn && settledAnchor != null
        && Math.hypot(...anchor.map((value, i) => value - settledAnchor[i])) <= 80;
      setColliderReadiness(world, stream, nextReady || insidePreparedArea);
      setReady(nextReady);
      return nextReady;
    } finally {
      if (profiling) recordCpuSection('Collider stream', performance.now() - startedAt);
    }
  }, [stream, world, gameplayScene, ecsWorld]);

  // Physics streaming must also make progress while the R3F frame loop is
  // throttled or paused in a background tab.
  useEffect(() => scheduleLoadingRetry(updateStream), [updateStream]);

  useFrame(() => {
    updateRespawns();
    updateStream();
  }, -110);

  return (
    <ObjectColliderRegistrationContext.Provider value={register}>
      <ObjectCollidersReadyContext.Provider value={ready}>{children}</ObjectCollidersReadyContext.Provider>
      <ObstacleBreakVFX getBounds={getObstacleBounds} />
    </ObjectColliderRegistrationContext.Provider>
  );
}
