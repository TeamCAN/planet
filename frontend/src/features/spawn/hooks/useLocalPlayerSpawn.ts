import { useEffect, useMemo, useRef, useState } from "react";
import { useRapier } from "@react-three/rapier";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { useSpawnStore } from "@/features/spawn/stores/useSpawnStore";
import {
  getFallbackSpawnPosition,
  getRandomPlanetDirection,
  pickSpawnDirection,
  resolveSpawnPosition,
  type PlayerSpawnPosition,
} from "@/features/spawn/playerSpawn";

const RESOLVE_TIMEOUT_MS = 8000;

export function useLocalPlayerSpawn(): {
  position: PlayerSpawnPosition | null;
  key: string | undefined;
} {
  const { world: rapierWorld } = useRapier();
  const role = useNetworkStore(state => state.role);
  const peerId = useNetworkStore(state => state.playerId);
  const spawnRequestId = useNetworkStore(state => state.spawnRequestId);
  const respawnRequestId = useSpawnStore(state => state.respawnRequestId);
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);
  const remotePlayerCount = useMemo(
    () => Object.keys(remotePlayers).filter(remotePeerId => remotePeerId !== peerId).length,
    [peerId, remotePlayers],
  );

  const [position, setPosition] = useState<PlayerSpawnPosition | null>(null);
  const [spawnSequence, setSpawnSequence] = useState(0);
  const previousRoleRef = useRef(role);
  const previousSpawnRequestIdRef = useRef(spawnRequestId);
  const previousRespawnRequestIdRef = useRef(respawnRequestId);
  const networkSpawnPendingRef = useRef(role === "client");

  useEffect(() => {
    const previousRole = previousRoleRef.current;
    if (previousRole === role) return;

    previousRoleRef.current = role;
    if (role === "client" && previousRole !== "client") {
      networkSpawnPendingRef.current = true;
      setPosition(null);
      setSpawnSequence(sequence => sequence + 1);
    }
  }, [role]);

  useEffect(() => {
    if (previousSpawnRequestIdRef.current === spawnRequestId) return;

    previousSpawnRequestIdRef.current = spawnRequestId;
    networkSpawnPendingRef.current = true;
    setPosition(null);
    setSpawnSequence(sequence => sequence + 1);
  }, [spawnRequestId]);

  useEffect(() => {
    if (previousRespawnRequestIdRef.current === respawnRequestId) return;

    previousRespawnRequestIdRef.current = respawnRequestId;
    networkSpawnPendingRef.current = role === "client";
    setPosition(null);
    setSpawnSequence(sequence => sequence + 1);
  }, [respawnRequestId, role]);

  useEffect(() => {
    if (position) return;

    const shouldUseNetworkSpawn = role === "client" || networkSpawnPendingRef.current;
    if (shouldUseNetworkSpawn && remotePlayerCount === 0) return;

    let cancelled = false;
    let frameId = 0;
    const startedAt = performance.now();
    const direction = shouldUseNetworkSpawn
      ? pickSpawnDirection(remotePlayers)
      : getRandomPlanetDirection();

    const tryResolve = () => {
      if (cancelled) return;

      const resolved = resolveSpawnPosition(direction, rapierWorld);
      if (resolved) {
        networkSpawnPendingRef.current = false;
        setPosition(resolved);
        return;
      }

      if (performance.now() - startedAt >= RESOLVE_TIMEOUT_MS) {
        networkSpawnPendingRef.current = false;
        setPosition(getFallbackSpawnPosition(direction));
        return;
      }

      frameId = requestAnimationFrame(tryResolve);
    };

    tryResolve();

    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
    };
  }, [position, rapierWorld, remotePlayerCount, remotePlayers, role, spawnSequence]);

  return {
    position,
    key: position?.join(":"),
  };
}
