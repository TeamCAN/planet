import { useEffect, useRef, useState } from "react";
import { useRapier } from "@react-three/rapier";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { useNetworkStore } from "@/features/network/usePeerNetwork";
import {
  pickSpawnDirection,
  getRandomPlanetDirection,
  resolveSpawnPosition,
  getFallbackSpawnPosition,
  type PlayerSpawnPosition,
} from "@/features/player/playerSpawn";

// Time-based (not frame-count-based) budget for the ground collider to answer the spawn raycast —
// a frame-count cap can expire well before this on a slow machine where terrain trimesh
// construction takes longer than expected (observed ~1.5s+ in dev for a single detail level).
const RESOLVE_TIMEOUT_MS = 8000;

/**
 * Drives the local player's spawn position: host/solo gets a random point anywhere on the
 * planet, client waits for host state and spawns near an existing player, and any later
 * `spawnRequestId` bump (e.g. respawn) re-triggers the same flow. The actual surface height is
 * resolved by raycasting onto the real ground collider (retried across frames in case the
 * terrain trimesh hasn't finished loading yet), so it always matches the physical world.
 *
 * Scenes just call this hook and feed the result into <PlayerRenderer position={...} key={...} />;
 * pass `enabled: false` to opt a scene out entirely (e.g. test scenes with a fixed debug position).
 */
export function useLocalPlayerSpawn(enabled = true): { position: PlayerSpawnPosition | null; key: string | undefined } {
  const { world: rapierWorld } = useRapier();
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);
  const myPeerId = useNetworkStore(state => state.peerId);
  const role = useNetworkStore(state => state.role);
  const spawnRequestId = useNetworkStore(state => state.spawnRequestId);
  const remotePlayerEntries = Object.entries(remotePlayers).filter(([peerId]) => peerId !== myPeerId);
  const remotePlayerCount = remotePlayerEntries.length;

  const [position, setPosition] = useState<PlayerSpawnPosition | null>(null);
  const lastRoleRef = useRef(role);
  const handledSpawnRequestIdRef = useRef(spawnRequestId);
  const networkSpawnPendingRef = useRef(false);

  // Only a genuine "join a room as client" transition should trigger a new spawn. Other role
  // changes — host/solo migrating to host via super-peer promotion, createRoom, leaveRoom — keep
  // the player exactly where they are; only joinRoom actually needs to place them near the host.
  if (lastRoleRef.current !== role) {
    const enteringClient = role === "client" && lastRoleRef.current !== "client";
    lastRoleRef.current = role;
    if (enteringClient) {
      networkSpawnPendingRef.current = true;
      setPosition(null);
    }
  }
  if (handledSpawnRequestIdRef.current !== spawnRequestId) {
    handledSpawnRequestIdRef.current = spawnRequestId;
    networkSpawnPendingRef.current = true;
    setPosition(null);
  }

  const shouldUseNetworkSpawn = role === "client" || networkSpawnPendingRef.current;
  // Wait until remote player state has arrived before picking a network spawn, to avoid overlapping with others.
  const shouldWaitForHostState = shouldUseNetworkSpawn && remotePlayerCount === 0;

  useEffect(() => {
    if (!enabled || position || shouldWaitForHostState) return;

    let cancelled = false;
    let frameId = 0;
    const startedAt = performance.now();
    const direction = shouldUseNetworkSpawn ? pickSpawnDirection(remotePlayers) : getRandomPlanetDirection();

    const tryResolve = () => {
      if (cancelled) return;
      const resolved = resolveSpawnPosition(direction, rapierWorld);
      if (resolved) {
        networkSpawnPendingRef.current = false;
        setPosition(resolved);
        return;
      }
      if (performance.now() - startedAt >= RESOLVE_TIMEOUT_MS) {
        console.error('[useLocalPlayerSpawn] Ground collider never answered the spawn raycast in time; using a rough fallback position.');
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, position, shouldWaitForHostState, shouldUseNetworkSpawn, rapierWorld]);

  if (!enabled) return { position: null, key: undefined };

  return {
    position,
    // Key forces PlayerRenderer to remount whenever the spawn position changes.
    key: position?.join(":"),
  };
}
