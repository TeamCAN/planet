import { useEffect, useLayoutEffect, useRef } from "react";
import { PerspectiveCamera } from "@react-three/drei";
import { useWorld } from "koota/react";
import { IsCamera } from "@/core/traits/IsCamera";
import { ThreeRef } from "@/core/traits/ThreeRef";
import * as THREE from "three";
import { useCameraInput } from "@/features/camera/hooks/useCameraInput";
import { usePersistCameraPosition } from "./hooks/usePersistCameraPosition";
import { BallCollider, RigidBody } from "@react-three/rapier";
import { useFrame } from "@react-three/fiber";
import { COLLISION_GROUPS } from "@/global/constants";
import { useCameraStore } from "./stores/useCameraStore";

export interface CameraProps {
  initialPosition?: [number, number, number];
  fov?: number;
  near?: number;
  far?: number;
  makeDefault?: boolean;
  inputEnabled?: boolean;
}

const _vec = new THREE.Vector3();

const BasicCamera = ({
  initialPosition = [0, 0, 10],
  fov = 75,
  near = 0.1,
  far = 1000,
  makeDefault = true,
  inputEnabled = true,
}: CameraProps) => {
  const kootaWorld = useWorld();
  const cameraRef = useRef<THREE.PerspectiveCamera>(null!);
  const rbRef = useRef<typeof RigidBody>(null);

  useLayoutEffect(() => {
    useCameraStore.getState().setBasicCameraRef(cameraRef.current);
    return () => {
      useCameraStore.getState().setBasicCameraRef(null);
    };
  }, []);

  useEffect(() => {
    if (cameraRef.current) {
      const cameraEntity = kootaWorld.spawn(
        IsCamera(),
        ThreeRef(cameraRef.current)
      );

      
      return () => {
        cameraEntity.destroy();
      };
    }
  }, [kootaWorld]);

  // 센서 위치 동기화
  useFrame(() => {
    if (rbRef.current && cameraRef.current) {
      cameraRef.current.getWorldPosition(_vec);
      rbRef.current.setTranslation(_vec);
    }
  });

  usePersistCameraPosition(cameraRef);
  useCameraInput(inputEnabled);

  return (
    <>
      <PerspectiveCamera
        ref={cameraRef}
        makeDefault={makeDefault}
        position={initialPosition}
        fov={fov}
        near={near}
        far={far}
        name="BasicCamera"
        />
      <RigidBody ref={rbRef} type="kinematicPosition" name="playerCamera" colliders={false} sensor >
        <BallCollider args={[0.5]} sensor collisionGroups={COLLISION_GROUPS.SENSOR}/>
      </RigidBody>
    </>
  );
}

export default function BasicCameraRenderer(props: CameraProps){
  return <BasicCamera {...props} />;
};
