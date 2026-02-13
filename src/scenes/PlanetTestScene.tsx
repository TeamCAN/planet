import { useEffect, useRef } from "react";
import PlayerRenderer from "@/features/player/PlayerRenderer";
import CameraRenderer from "@/features/camera/CameraRenderer";
import SphereRenderer from "@/global/components/SphereRenderer";
import { Physics, RigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/global/constants";
import { useHelper } from "@react-three/drei";
import { DynamicSphereObstacle } from "@/global/components/dynamicSphereObstacle";
import { DynamicBoxObstacle } from "@/global/components/dynamicBoxObstacle";
import { useObstacleStore } from "@/features/ui/stores/useObstacleStore";
import { ObstacleLayer } from "@/features/ui/stores/types";
import * as THREE from "three"

export default function PlanetTestScene() {
  const lightRef = useRef(null!);
  const addObstacle = useObstacleStore((state) => state.addObstacle);
  const clearObstacles = useObstacleStore((state) => state.clearObstacles);

  useHelper(lightRef, THREE.DirectionalLightHelper, 1);

  useEffect(() => {
    clearObstacles();

    addObstacle({
      id: 'sphere-1',
      position: [0, planetSettings.radius + 10, 20],
      size: [10, 10, 10],
      type: 'sphere',
      layer: ObstacleLayer.Default,
    });

    addObstacle({
      id: 'box-1',
      position: [-15, planetSettings.radius + 10, 20],
      size: [1, 1, 1],
      type: 'box',
      layer: ObstacleLayer.Default,
    });
  }, [addObstacle, clearObstacles]);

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
      <DynamicSphereObstacle id="sphere-1" position={[0, planetSettings.radius + 10, 20]} />
      <DynamicBoxObstacle id="box-1" position={[-15, planetSettings.radius + 10, 20]} />
    </Physics>
    <ambientLight color={"white"} intensity={3} />
  </>
}
