import { useRef } from "react";
import PlayerRenderer from "@/features/player/PlayerRenderer";
import SphereRenderer from "@/global/components/SphereRenderer";
import { RigidBody } from '@react-three/rapier';
import { PhysicsWrapper } from "@/global/components/PhysicsWrapper";
import WorldTick from "@/global/lifecycles/WorldTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/global/constants";
import { useHelper } from "@react-three/drei";
import * as THREE from "three"

export default function PlanetTestScene() {
  const lightRef = useRef(null!);
  useHelper(lightRef, THREE.DirectionalLightHelper, 1);
  return <>
    <PhysicsWrapper>
      <SphericalGravitySystem gravityStrength={9.81} />
      <WorldTick />
      <PlayerRenderer position={[0, planetSettings.radius + 10, 0]} />
      <SphereRenderer radius={planetSettings.radius} />
      <RigidBody type="dynamic" position={[0, planetSettings.radius + 10, 20]}>
        <mesh receiveShadow castShadow>
          <boxGeometry />
          <meshStandardMaterial color={"#ddd"} side={2} />
        </mesh>
      </RigidBody>
    </PhysicsWrapper>
    <ambientLight color={"white"} intensity={3} />
  </>
}
