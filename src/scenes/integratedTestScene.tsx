import PlayerRenderer from "@/features/player/PlayerRenderer";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import CameraRenderer from "@/features/camera/CameraRenderer";
import SphereRenderer from "@/global/components/SphereRenderer";
import { Physics } from "@react-three/rapier";
import WorldTick from "@/global/lifecycles/WorldTick";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/global/constants";
import { useHelper } from "@react-three/drei";
import { useRef } from "react";
import * as THREE from "three";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";

export default function IntegratedTestScene() {
  const lightRef = useRef(null!);
  useHelper(lightRef, THREE.DirectionalLightHelper, 1);

  const remotePlayers = useRemotePlayerStore((state) => state.remotePlayers);

  return (
    <Physics gravity={[0, 0, 0]} interpolate={true}>
      <SphericalGravitySystem gravityStrength={9.81} />
      <WorldTick />
      <NetworkTick />
      <CameraRenderer />

      <PlayerRenderer position={[0, planetSettings.radius + 10, 0]} />

      {Object.entries(remotePlayers).map(([peerId, transform]) => (
        <RemotePlayerRenderer
          key={peerId}
          peerId={peerId}
          position={transform.position}
          rotation={transform.rotation}
        />
      ))}

      <SphereRenderer radius={planetSettings.radius} />

      <directionalLight ref={lightRef} position={[50, 100, 50]} intensity={2} castShadow />
      <ambientLight color={"white"} intensity={3} />
    </Physics>
  );
}
