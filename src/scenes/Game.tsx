import { useEffect } from 'react';
import PlayerRenderer from "@/features/player/PlayerRenderer";
import CameraRenderer from "@/features/camera/CameraRenderer";
import GroundRenderer from "@/global/components/GroundRenderer";
import { Physics, RigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import { renderSettings } from "@/global/constants";
import { useObstacleStore } from "@/ui/stores/useObstacleStore";

export default function Game() {
  const addObstacle = useObstacleStore((state) => state.addObstacle);
  const clearObstacles = useObstacleStore((state) => state.clearObstacles);

  useEffect(() => {
    // Clear previous obstacles
    clearObstacles();

    // Register obstacles for minimap
    addObstacle({
      id: 'ground',
      position: [0, -1, -2],
      size: [10, 0.1, 10],
    });

    // Add some example obstacles (boxes)
    addObstacle({
      id: 'box-1',
      position: [3, 0.5, -2],
      size: [1, 1, 1],
    });

    addObstacle({
      id: 'box-2',
      position: [-4, 0.5, 2],
      size: [1.5, 1, 1.5],
    });

    addObstacle({
      id: 'box-3',
      position: [2, 0.5, 3],
      size: [2, 1, 0.5],
    });
  }, [addObstacle, clearObstacles]);

  return <>
    <Physics
      gravity={[0, -9.81, 0]}
      interpolate={true}
    >
      <WorldTick />
      <CameraRenderer />
      <PlayerRenderer />
      <GroundRenderer />

      {/* Ground plane */}
      <RigidBody type="fixed" position={[0, -1, -2]}>
        <mesh receiveShadow>
          <planeGeometry args={[10, 10, 1]}/>
          <meshStandardMaterial color={"#ddd"} side={2}/>
        </mesh>
      </RigidBody>

      {/* Example obstacles */}
      <RigidBody type="fixed" position={[3, 0.5, -2]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial color="#8B4513" />
        </mesh>
      </RigidBody>

      <RigidBody type="fixed" position={[-4, 0.5, 2]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.5, 1, 1.5]} />
          <meshStandardMaterial color="#2F4F4F" />
        </mesh>
      </RigidBody>

      <RigidBody type="fixed" position={[2, 0.5, 3]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[2, 1, 0.5]} />
          <meshStandardMaterial color="#556B2F" />
        </mesh>
      </RigidBody>
    </Physics>
    <ambientLight color={"white"} intensity={1}/>
  </>
}