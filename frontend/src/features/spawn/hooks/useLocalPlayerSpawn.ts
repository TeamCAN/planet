import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRapier } from "@react-three/rapier";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { useSpawnStore } from "@/features/spawn/stores/useSpawnStore";
import {
  getRandomPlanetDirection,
  pickSpawnDirection,
  resolveSpawnPosition,
  resolveSpawnPositionFromTerrain,
  type PlayerSpawnPosition,
} from "@/features/spawn/playerSpawn";
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { scheduleLoadingRetry } from '@/global/utils/loadingScheduler';

const RESOLVE_RETRY_MS = 8000;

export function useLocalPlayerSpawn(): {
  position: PlayerSpawnPosition | null;
  key: string | undefined;
} {
  const { world: rapierWorld } = useRapier();
  const role = useNetworkStore(state => state.role);
  const spawnRequestId = useNetworkStore(state => state.spawnRequestId);
  const respawnRequestId = useSpawnStore(state => state.respawnRequestId);

  const [position, setPosition] = useState<PlayerSpawnPosition | null>(null);
  const [spawnSequence, setSpawnSequence] = useState(0);
  const spawnStartedAtRef = useRef(0);
  const spawnDirectionRef = useRef(getRandomPlanetDirection());
  const previousRoleRef = useRef(role);
  const previousSpawnRequestIdRef = useRef(spawnRequestId);
  const previousRespawnRequestIdRef = useRef(respawnRequestId);
  const networkSpawnPendingRef = useRef(role === "client");
  const preparedSpawnSequenceRef = useRef(-1);

  useEffect(() => {
    const previousRole = previousRoleRef.current;
    if (previousRole === role) return;

    previousRoleRef.current = role;
    if (role === "client" && previousRole !== "client" && !position) {
      networkSpawnPendingRef.current = true;
      queueMicrotask(() => {
        setPosition(null);
        setSpawnSequence(sequence => sequence + 1);
      });
    }
  }, [position, role]);

  useEffect(() => {
    if (previousSpawnRequestIdRef.current === spawnRequestId) return;

    previousSpawnRequestIdRef.current = spawnRequestId;
    networkSpawnPendingRef.current = true;
    queueMicrotask(() => {
      setPosition(null);
      setSpawnSequence(sequence => sequence + 1);
    });
  }, [spawnRequestId]);

  useEffect(() => {
    if (previousRespawnRequestIdRef.current === respawnRequestId) return;

    previousRespawnRequestIdRef.current = respawnRequestId;
    networkSpawnPendingRef.current = role === "client";
    queueMicrotask(() => {
      setPosition(null);
      setSpawnSequence(sequence => sequence + 1);
    });
  }, [respawnRequestId, role]);

  useLayoutEffect(() => {
    if (position || preparedSpawnSequenceRef.current === spawnSequence) return;

    preparedSpawnSequenceRef.current = spawnSequence;
    const shouldUseNetworkSpawn = role === "client" || networkSpawnPendingRef.current;
    spawnStartedAtRef.current = performance.now();
    spawnDirectionRef.current = shouldUseNetworkSpawn
      ? pickSpawnDirection(useRemotePlayerStore.getState().remotePlayers)
      : getRandomPlanetDirection();
    useSpawnStore.getState().setPhysicsAnchor(spawnDirectionRef.current.toArray());
    useLoadingStore.getState().beginPlayerSpawn();
  }, [position, role, spawnSequence]);

  useEffect(() => {
    if (position) return;

    return scheduleLoadingRetry(() => {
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
    });
  }, [position, rapierWorld, spawnSequence]);

  return {
    position,
    key: position?.join(":"),
  };
}
