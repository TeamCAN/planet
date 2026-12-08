import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRapier } from "@react-three/rapier";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { getNetworkSpawnPlayers } from '@/features/spawn/getNetworkSpawnPlayers';
import { useSpawnStore } from "@/features/spawn/stores/useSpawnStore";
import {
  getRandomPlanetDirection,
  pickSpawnDirection,
  resolveSpawnPosition,
  resolveSpawnPositionFromTerrain,
  type PlayerSpawnPlanner,
  type PlayerSpawnPosition,
} from "@/features/spawn/playerSpawn";
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { scheduleLoadingRetry } from '@/global/utils/loadingScheduler';
import * as THREE from 'three';
import { beginCpuSection, endCpuSection } from '@/global/utils/cpuFrameProfiler';

const RESOLVE_RETRY_MS = 8000;
const RESOLVE_TIMEOUT_MS = 24000;

/** 행성별 스폰 지점 선정 규칙. 없으면 물리 레이캐스트로 지면을 찾는다. */
export interface LocalPlayerSpawnPlanners {
  spawn?: PlayerSpawnPlanner;
  respawn?: PlayerSpawnPlanner;
}
const NO_PLANNERS: LocalPlayerSpawnPlanners = {};

export function useLocalPlayerSpawn(active = true, planners = NO_PLANNERS): {
  position: PlayerSpawnPosition | null;
  key: string | undefined;
  retainedPosition: PlayerSpawnPosition | null;
  sequence: number;
} {
  const { world: rapierWorld } = useRapier();
  const roomId = useNetworkStore(state => state.roomId);
  const spawnRequestId = useNetworkStore(state => state.spawnRequestId);
  const respawnRequestId = useSpawnStore(state => state.respawnRequestId);

  const [initialLandingPlan] = useState(() => {
    const state = useSpawnStore.getState();
    return { position: state.landingPosition, direction: state.landingDirection };
  });
  const plannedLandingDirectionRef = useRef(initialLandingPlan.position ? null : initialLandingPlan.direction);
  const [position, updatePosition] = useState<PlayerSpawnPosition | null>(
    initialLandingPlan.position,
  );
  const [retainedPosition, setRetainedPosition] = useState(initialLandingPlan.position);
  const setPosition = useCallback((next: PlayerSpawnPosition | null) => {
    updatePosition(next);
    if (next) {
      useSpawnStore.getState().setColliderAnchor(next);
      setRetainedPosition(next);
    }
  }, []);
  const [spawnSequence, setSpawnSequence] = useState(0);
  const spawnStartedAtRef = useRef(0);
  const resolveStartedAtRef = useRef(0);
  const spawnDirectionRef = useRef(
    initialLandingPlan.direction
      ? new THREE.Vector3(...initialLandingPlan.direction).normalize()
      : getRandomPlanetDirection(),
  );
  const previousRoomIdRef = useRef(roomId);
  const previousSpawnRequestIdRef = useRef(spawnRequestId);
  const previousRespawnRequestIdRef = useRef(respawnRequestId);
  const respawnPendingRef = useRef(false);
  const plannedSpawnPositionRef = useRef<PlayerSpawnPosition | null>(null);
  const networkSpawnPendingRef = useRef(Boolean(roomId));
  const preparedSpawnSequenceRef = useRef(-1);

  useEffect(() => {
    const previousRoomId = previousRoomIdRef.current;
    if (previousRoomId === roomId) return;

    previousRoomIdRef.current = roomId;
    if (roomId && !previousRoomId && !position) {
      networkSpawnPendingRef.current = true;
      queueMicrotask(() => {
        setPosition(null);
        setSpawnSequence(sequence => sequence + 1);
      });
    }
  }, [position, roomId, setPosition]);

  useEffect(() => {
    if (previousSpawnRequestIdRef.current === spawnRequestId) return;

    previousSpawnRequestIdRef.current = spawnRequestId;
    // Selection owns the prepared position throughout the camera flight.
    // Later syncs during gameplay must still use normal network spawning.
    if (!active && initialLandingPlan.position) {
      networkSpawnPendingRef.current = false;
      return;
    }
    networkSpawnPendingRef.current = true;
    queueMicrotask(() => {
      setPosition(null);
      setSpawnSequence(sequence => sequence + 1);
    });
  }, [active, initialLandingPlan.position, spawnRequestId, setPosition]);

  useEffect(() => {
    if (previousRespawnRequestIdRef.current === respawnRequestId) return;

    previousRespawnRequestIdRef.current = respawnRequestId;
    plannedLandingDirectionRef.current = null;
    respawnPendingRef.current = true;
    networkSpawnPendingRef.current = Boolean(roomId);
    queueMicrotask(() => {
      setPosition(null);
      setSpawnSequence(sequence => sequence + 1);
    });
  }, [respawnRequestId, roomId, setPosition]);

  useLayoutEffect(() => {
    if (position || preparedSpawnSequenceRef.current === spawnSequence) return;

    preparedSpawnSequenceRef.current = spawnSequence;
    const shouldUseNetworkSpawn = Boolean(roomId) || networkSpawnPendingRef.current;
    spawnStartedAtRef.current = performance.now();
    resolveStartedAtRef.current = spawnStartedAtRef.current;
    const planSpawn = respawnPendingRef.current ? planners.respawn : planners.spawn;
    let spawnPlan;
    const planScope = beginCpuSection('player:spawn-plan');
    try {
      spawnPlan = planSpawn?.(getNetworkSpawnPlayers(), shouldUseNetworkSpawn) ?? null;
    } catch (error) {
      console.error('[useLocalPlayerSpawn] Spawn planning failed:', error);
      useLoadingStore.getState().failPlayerSpawn('스폰 위치를 준비하지 못했습니다. 다시 시도해 주세요.');
      return;
    } finally {
      endCpuSection(planScope);
    }
    respawnPendingRef.current = false;
    plannedSpawnPositionRef.current = spawnPlan?.position ?? null;
    useSpawnStore.getState().setColliderAnchor(spawnPlan?.position ?? null);
    spawnDirectionRef.current = spawnPlan
      ? new THREE.Vector3(...spawnPlan.direction)
      : plannedLandingDirectionRef.current
      ? new THREE.Vector3(...plannedLandingDirectionRef.current).normalize()
      : shouldUseNetworkSpawn
        ? pickSpawnDirection(getNetworkSpawnPlayers())
        : getRandomPlanetDirection();
    plannedLandingDirectionRef.current = null;
    useSpawnStore.getState().setPhysicsAnchor(spawnDirectionRef.current.toArray());
    useLoadingStore.getState().beginPlayerSpawn();
  }, [planners, position, roomId, spawnSequence]);

  useEffect(() => {
    if (position) return;

    const resolve = () => {
      if (useLoadingStore.getState().playerSpawnStatus === 'failed') return true;
      if (performance.now() - resolveStartedAtRef.current >= RESOLVE_TIMEOUT_MS) {
        useLoadingStore.getState().failPlayerSpawn('안전한 스폰 위치를 찾지 못했습니다. 다시 시도해 주세요.');
        return true;
      }
      if (plannedSpawnPositionRef.current) {
        const plannedPosition = plannedSpawnPositionRef.current;
        plannedSpawnPositionRef.current = null;
        networkSpawnPendingRef.current = false;
        setPosition(plannedPosition);
        return true;
      }

      const direction = spawnDirectionRef.current;
      const resolved = resolveSpawnPosition(direction, rapierWorld);
      if (resolved) {
        networkSpawnPendingRef.current = false;
        setPosition(resolved);
        return true;
      }

      if (useLoadingStore.getState().sceneProgress >= 100) {
        const terrainPosition = resolveSpawnPositionFromTerrain(direction);
        if (terrainPosition) {
          networkSpawnPendingRef.current = false;
          setPosition(terrainPosition);
          return true;
        }
      }

      if (performance.now() - spawnStartedAtRef.current >= RESOLVE_RETRY_MS) {
        const recoveryPosition = resolveSpawnPosition(direction, rapierWorld, false);
        if (recoveryPosition) {
          networkSpawnPendingRef.current = false;
          setPosition(recoveryPosition);
          return true;
        }
        useSpawnStore.getState().setPhysicsAnchor(direction.toArray());
        spawnStartedAtRef.current = performance.now();
      }

      return false;
    };
    return scheduleLoadingRetry(() => {
      const resolveScope = beginCpuSection('player:spawn-resolve');
      try { return resolve(); }
      catch (error) {
        console.error('[useLocalPlayerSpawn] Spawn resolution failed:', error);
        useLoadingStore.getState().failPlayerSpawn('스폰 지면을 준비하지 못했습니다. 다시 시도해 주세요.');
        return true;
      } finally {
        endCpuSection(resolveScope);
      }
    });
  }, [position, rapierWorld, spawnSequence, setPosition]);

  return {
    position,
    key: position?.join(":"),
    retainedPosition,
    sequence: spawnSequence,
  };
}
