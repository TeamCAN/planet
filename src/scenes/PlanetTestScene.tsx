import PlayerRenderer from "@/features/player/PlayerRenderer";
import CameraRenderer from "@/features/camera/CameraRenderer";
import SphereRenderer from "@/global/components/SphereRenderer";
import { Physics, RigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/global/constants";
import { useHelper } from "@react-three/drei";
import { PlanetObject } from '@/global/components/PlanetObject';
import { useRef } from "react";
import * as THREE from "three"

export default function PlanetTestScene() {
  const lightRef = useRef(null!);
  useHelper(lightRef, THREE.DirectionalLightHelper, 1);
  return <>
    <Physics
      gravity={[0, 0, 0]}
      interpolate={true}
    >
      <SphericalGravitySystem gravityStrength={9.81} />
      <WorldTick />
      <CameraRenderer />
      <PlayerRenderer position={[0, planetSettings.radius + 10, 0]} />
      <SphereRenderer radius={planetSettings.radius} />
      <PlanetObject altitude={5}>
        <RigidBody type="fixed" colliders="ball" position={[-18.183024837053964, 503.4071133550391, -35.71632443745973]}>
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
    <ambientLight color={"white"} intensity={3} />
  </>
}
