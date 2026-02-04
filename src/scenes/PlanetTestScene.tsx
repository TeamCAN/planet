import PlayerRenderer from "@/features/player/PlayerRenderer";
import CameraRenderer from "@/features/camera/CameraRenderer";
import SphereRenderer from "@/global/components/SphereRenderer";
import { BallCollider, Physics, RigidBody } from '@react-three/rapier';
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
      {/* <PlanetObject>
        <RigidBody type="dynamic" position={[-39.26766336783844, 497.91554693702597, 23.198248469064026]} colliders={false} scale={undefined}>
          <BallCollider args={[5]} />
          <mesh receiveShadow castShadow position={[0, 0, 0]}>
            <sphereGeometry args={[5]} />
            <meshStandardMaterial color={"#ddd"} side={2} />
          </mesh>
        </RigidBody>
      </PlanetObject> */}
      <PlanetObject>
        <mesh position={[146.08389857518682, 387.12494365469456, 280.7022845960183]} castShadow={true} receiveShadow={true}>
          <sphereGeometry args={[5]} />
          <meshStandardMaterial color="red" />
        </mesh>
      </PlanetObject>
      <RigidBody type="dynamic" position={[0, planetSettings.radius + 10, 20]}>
        <mesh receiveShadow castShadow>
          <boxGeometry />
          <meshStandardMaterial color={"#ddd"} side={2} />
        </mesh>
      </RigidBody>
    </Physics>
    <ambientLight color={"white"} intensity={3} />
  </>
}
