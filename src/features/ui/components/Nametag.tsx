import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import type { MutableRefObject } from 'react';

export interface NametagProps {
  target: MutableRefObject<any>;
  label: string;
  offset?: [number, number, number];
}

const _targetPos = new THREE.Vector3();
const _direction = new THREE.Vector3();

export function Nametag({ target, label, offset = [0, 2, 0] }: NametagProps) {
  const groupRef = useRef<THREE.Group>(null);
  const { camera } = useThree();

  useFrame(() => {
    if (!groupRef.current || !target.current) return;

    const pos = target.current.translation
      ? target.current.translation()
      : target.current.position;

    _targetPos.set(pos.x + offset[0], pos.y + offset[1], pos.z + offset[2]);
    groupRef.current.position.copy(_targetPos);

    _direction.subVectors(camera.position, _targetPos);
    groupRef.current.rotation.set(0, Math.atan2(_direction.x, _direction.z), 0);
  });

  return (
    <group ref={groupRef}>
      <Text fontSize={0.3} color="white" anchorX="center" anchorY="bottom">
        {label}
      </Text>
    </group>
  );
}
