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

export default function PlanetTestScene() {
  const lightRef = useRef(null!);
  useHelper(lightRef, THREE.DirectionalLightHelper, 1);
  return <>
    <color attach="background" args={["black"]} />
    <SphericalGravitySystem gravityStrength={9.81} />
    <WorldTick />\
    <PlayerRenderer position={[0, planetSettings.radius + 20, 0]}>
      <SnowballRenderer />
    </PlayerRenderer>\
    <SnowyPlanetRenderer />
    <group>
      <PlanetObject position={[-89.73, 542.94, -61.03]} altitude={0}>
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
      <TreeRenderer type={"005"} position={[-26.64, 624.1, 23.24]} />
    </group>
    <ambientLight color={"#ffffff"} intensity={2.5} />
    <hemisphereLight args={['#e9fbff', '#56e9ff', 0.1]} />
  </>
}
