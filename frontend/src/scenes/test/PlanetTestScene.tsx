import { useRef } from "react";
import PlayerRenderer from "@/features/player/PlayerRenderer";
import WorldTick from "@/global/lifecycles/WorldTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/features/planet/constants";
import { useHelper } from "@react-three/drei";
import * as THREE from "three"
import SnowyPlanetWorldRenderer from "@/features/planet/snow/SnowyPlanetWorldRenderer";
import SnowballRenderer from "@/features/snowball/SnowballRenderer";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import NetworkEventDrainer from "@/global/lifecycles/NetworkEventDrainer";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import PhysicsTick from "@/global/lifecycles/PhysicsTick";
import { useNetworkStore } from "@/features/network/usePeerNetwork";
import { useLocalPlayerSpawn } from "@/features/player/hooks/useLocalPlayerSpawn";

// Set to true to spawn via the shared spawn system (random planet/near-player position)
// instead of the fixed debug position below.
const USE_SPAWN_SYSTEM = true;
const FIXED_DEBUG_POSITION: [number, number, number] = [0, planetSettings.radius + 5, 0];

export default function PlanetTestScene() {
  const lightRef = useRef(null!);
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);
  const myPeerId = useNetworkStore(state => state.peerId);
  const { position: spawnedPosition, key: spawnKey } = useLocalPlayerSpawn(USE_SPAWN_SYSTEM);
  const playerPosition = USE_SPAWN_SYSTEM ? spawnedPosition : FIXED_DEBUG_POSITION;
  useHelper(lightRef, THREE.DirectionalLightHelper, 1);
  return <>
    <color attach="background" args={["black"]} />
    <SphericalGravitySystem gravityStrength={9.81} />
    <WorldTick />
    <PhysicsTick />
    <NetworkTick />
    <NetworkEventDrainer />
    {playerPosition && (
      <PlayerRenderer key={USE_SPAWN_SYSTEM ? spawnKey : undefined} position={playerPosition}>
        <SnowballRenderer />
      </PlayerRenderer>
    )}
    <SnowyPlanetWorldRenderer />
    {Object.entries(remotePlayers).filter(([peerId]) => peerId !== myPeerId).map(([peerId, transform]) => (
      <RemotePlayerRenderer
        key={peerId}
        peerId={peerId}
        position={transform.position}
        rotation={transform.rotation}
      />
    ))}
    {/* <ambientLight color={"white"} intensity={0.6} /> */}
    <hemisphereLight groundColor={"#c0c0c0"} intensity={0.6} />
  </>
}
