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
import { snowGlobePalette } from "@/features/graphic/visualPalette";
import { CameraSound } from "@/features/audio/CameraSound";
import { useLocalPlayerSpawn } from "@/features/spawn/hooks/useLocalPlayerSpawn";

// Test scene for the snowy planet world renderer with basic multiplayer (remote players) support.
export default function PlanetTestScene() {
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);
  const myPeerId = useNetworkStore(state => state.peerId);
  const { position: localSpawnPosition, key: localSpawnKey } = useLocalPlayerSpawn();
  useHelper(lightRef, THREE.DirectionalLightHelper, 1);
  return <>
    <color attach="background" args={[snowGlobePalette.space]} />
    <CameraSound soundName="wind" volume={1} />
    <color attach="background" args={["black"]} />
    <SphericalGravitySystem gravityStrength={9.81} />
    <WorldTick />
    <PhysicsTick />
    <NetworkTick />
    <NetworkEventDrainer />
    {localSpawnPosition && (
      <PlayerRenderer key={localSpawnKey} position={localSpawnPosition}>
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
  </>
}
