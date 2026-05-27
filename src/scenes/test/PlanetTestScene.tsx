import { useRef } from "react";
import PlayerRenderer from "@/features/player/PlayerRenderer";
import WorldTick from "@/global/lifecycles/WorldTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/features/planet/constants";
import { useHelper } from "@react-three/drei";
import { PlanetObject } from '@/global/components/canvas/helpers/PlanetObject';
import * as THREE from "three"
import SnowyPlanetRenderer from "@/features/planet/SnowyPlanetRenderer";
import SnowballRenderer from "@/features/snowball/SnowballRenderer";
import { TreeRenderer } from "@/global/components/canvas/models/TreeRenderer";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import RemoteSnowballRenderer from "@/features/snowball/RemoteSnowballRenderer";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { useRemoteSnowballStore } from "@/features/snowball/stores/useRemoteSnowballStore";
import { useNetworkStore } from "@/features/network/usePeerNetwork";

export default function PlanetTestScene() {
  const lightRef = useRef(null!);
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);
  const remoteSnowballs = useRemoteSnowballStore(state => state.snowballs);
  const myPeerId = useNetworkStore(state => state.peerId);
  useHelper(lightRef, THREE.DirectionalLightHelper, 1);
  return <>
    <color attach="background" args={["black"]} />
    <SphericalGravitySystem gravityStrength={9.81} />
    <WorldTick />
    <NetworkTick />
    <PlayerRenderer position={[0, planetSettings.radius + 10, 0]}>
      <SnowballRenderer />
    </PlayerRenderer>
    <SnowyPlanetRenderer />
    <group>
      <PlanetObject position={[13.19, 542.94, 17.15]} altitude={5 + 10}>
        <mesh castShadow={true} receiveShadow={true} visible={true}>
          <sphereGeometry args={[5]} />
          <meshStandardMaterial color="red" />
        </mesh>
      </PlanetObject>
      <PlanetObject altitude={0.5} position={[41.38, 531.87, -39.14]}>
        <mesh receiveShadow castShadow>
          <boxGeometry />
          <meshStandardMaterial color={"#ddd"} side={2} />
        </mesh>
      </PlanetObject>
      <TreeRenderer type={"005"} position={[-9.09, 538.85, -1.27]} />
    </group>
    {Object.entries(remotePlayers).map(([peerId, transform]) => (
      <RemotePlayerRenderer
        key={peerId}
        peerId={peerId}
        position={transform.position}
        rotation={transform.rotation}
      />
    ))}
    {Object.entries(remoteSnowballs)
      .filter(([peerId]) => peerId !== myPeerId)
      .map(([, snowball]) => (
        <RemoteSnowballRenderer key={snowball.snowballId} snowball={snowball} />
      ))}
    <ambientLight color={"white"} intensity={3} />
  </>
}
