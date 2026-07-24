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
import { snowGlobePalette } from "@/features/graphic/visualPalette";

// Test scene for the snowy planet world renderer with basic multiplayer (remote players) support.
export default function PlanetTestScene() {
  const lightRef = useRef(null!);
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);
  const myPeerId = useNetworkStore(state => state.peerId);
  useHelper(lightRef, THREE.DirectionalLightHelper, 1);
  return <>
    <color attach="background" args={[snowGlobePalette.space]} />
    <SphericalGravitySystem gravityStrength={9.81} />
    <WorldTick />
    <PhysicsTick />
    <NetworkTick />
    <NetworkEventDrainer />
    <PlayerRenderer position={[0, planetSettings.radius + 4, 0]}>
      <SnowballRenderer />
    </PlayerRenderer>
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
    <hemisphereLight
      color={snowGlobePalette.skyLight}
      groundColor={snowGlobePalette.groundBounce}
      intensity={0.75}
    />
  </>
}
