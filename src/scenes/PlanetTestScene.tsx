import PlayerRenderer from "@/features/player/PlayerRenderer";
import CameraRenderer from "@/features/camera/CameraRenderer";
import { Physics, RigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/features/planet/constants";
import { useHelper } from "@react-three/drei";
import { PlanetObject } from '@/global/components/PlanetObject';
import { useRef } from "react";
import * as THREE from "three"
import SnowyPlanetRenderer from "@/features/planet/SnowyPlanetRenderer";

export default function PlanetTestScene() {
  const lightRef = useRef(null!);
  useHelper(lightRef, THREE.DirectionalLightHelper, 1);
  return <>
    <color attach="background" args={["#050505"]} />
    <Physics
      gravity={[0, 0, 0]}
      interpolate={true}
    >
      <SphericalGravitySystem gravityStrength={9.81} />
      <WorldTick />
      <CameraRenderer />
      <PlayerRenderer position={[0, planetSettings.radius + 200, 0]} />
      <SnowyPlanetRenderer/>
      <PlanetObject altitude={5}>
        <RigidBody type="fixed" colliders="ball" position={[3.2, 512.37, -40.47]}>
          <mesh castShadow={true} receiveShadow={true} position={[0, 0, 0]}>
            <sphereGeometry args={[5]} />
            <meshStandardMaterial color="red" />
          </mesh>
        </RigidBody>
      </PlanetObject>
      <PlanetObject altitude={0.5}>
        <RigidBody type="dynamic" position={[5.229539489600843, 499.52715582212153, -21.10148129844475]}>
          <mesh receiveShadow castShadow>
            <boxGeometry />
            <meshStandardMaterial color={"#ddd"} side={2} />
          </mesh>
        </RigidBody>
      </PlanetObject>
    </Physics>
    <ambientLight color={"white"} intensity={2} />
  </>
}
