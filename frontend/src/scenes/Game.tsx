import { useRef } from "react";
import PlayerRenderer from "@/features/player/PlayerRenderer";
import GroundRenderer from "@/global/components/canvas/models/GroundRenderer";
import { RigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import NetworkEventDrainer from "@/global/lifecycles/NetworkEventDrainer";
import PhysicsTick from "@/global/lifecycles/PhysicsTick";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { getDefaultPlayerSpawnPosition, getRandomPlayerSpawnPosition } from "@/features/spawn/playerSpawn";
import { CameraSound } from "@/features/audio/CameraSound";
import SnowballRenderer from "@/features/snowball/SnowballRenderer";
import SnowGameplayTick from "@/features/snowball/lifecycles/SnowGameplayTick";

export default function Game() {
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);
  const myPeerId = useNetworkStore(state => state.playerId);
  const role = useNetworkStore(state => state.role);
  const spawnRequestId = useNetworkStore(state => state.spawnRequestId);
  const remotePlayerEntries = Object.entries(remotePlayers).filter(([peerId]) => peerId !== myPeerId);
  const localSpawnPositionRef = useRef<ReturnType<typeof getDefaultPlayerSpawnPosition> | null>(null);
  const lastRoleRef = useRef(role);
  const handledSpawnRequestIdRef = useRef(spawnRequestId);
  const networkSpawnPendingRef = useRef(false);

  // Network role changed (e.g. connected as client/host): reset spawn position accordingly.
  // Host spawns immediately at the default position; client must wait for a network-driven spawn.
  if (lastRoleRef.current !== role) {
    lastRoleRef.current = role;
    localSpawnPositionRef.current = role === "client" ? null : getDefaultPlayerSpawnPosition();
    networkSpawnPendingRef.current = role === "client";
  }

  // A new spawn was requested (e.g. respawn): clear the current position and mark a network spawn as pending.
  if (handledSpawnRequestIdRef.current !== spawnRequestId) {
    handledSpawnRequestIdRef.current = spawnRequestId;
    localSpawnPositionRef.current = null;
    networkSpawnPendingRef.current = true;
  }

  const shouldUseNetworkSpawn = role === "client" || networkSpawnPendingRef.current;
  // Wait until remote player state has arrived before picking a random spawn, to avoid overlapping with others.
  const shouldWaitForHostState = shouldUseNetworkSpawn && remotePlayerEntries.length === 0;

  // Once ready, pick a random spawn point avoiding existing players (network spawn) or the fixed default spot.
  if (!shouldWaitForHostState && !localSpawnPositionRef.current) {
    localSpawnPositionRef.current =
      shouldUseNetworkSpawn ? getRandomPlayerSpawnPosition(remotePlayers) : getDefaultPlayerSpawnPosition();
    networkSpawnPendingRef.current = false;
  }
  // Key forces PlayerRenderer to remount whenever the spawn position changes.
  const localSpawnKey = localSpawnPositionRef.current?.join(":");

  return <>
    <CameraSound soundName="wind" volume={1} />
    <WorldTick />
    <PhysicsTick />
    <SnowGameplayTick />
    <NetworkTick />
    <NetworkEventDrainer />
    {localSpawnPositionRef.current && <PlayerRenderer key={localSpawnKey} position={localSpawnPositionRef.current} />}
    <SnowballRenderer />
    <GroundRenderer />

    {remotePlayerEntries.map(([peerId, transform]) => (
      <RemotePlayerRenderer
        key={peerId}
        peerId={peerId}
        position={transform.position}
        rotation={transform.rotation}
        isProne={transform.isProne}
      />
    ))}

    <RigidBody type="fixed" position={[0, -1, -2]}>
      <mesh receiveShadow>
        <planeGeometry args={[10, 10, 1]}/>
        <meshStandardMaterial color={"#ddd"} side={2}/>
      </mesh>
    </RigidBody>
  </>
}
