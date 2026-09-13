import { useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { SpawnedItem } from '../types';
import { ITEM_COLORS, ITEM_SCALES } from '../constants';
import { usePlanetLightBounceEntity } from '@/core/hooks/usePlanetLightBounceEntity';
import { StandardNodeMaterial } from '@/features/graphic/materials/StandardNodeMaterial';

const FLOAT_SPEED = 1.8;
const FLOAT_AMP = 0.25;
const SPIN_SPEED = 1.4;

const _floatOffset = new THREE.Vector3();

// Renders a single spawned item as a floating, spinning glowing cube above the planet surface.
export function ItemRenderer({ item }: { item: SpawnedItem }) {
  const groupRef = useRef<THREE.Group>(null!);
  usePlanetLightBounceEntity(groupRef);
  const [phase] = useState(() => Math.random() * Math.PI * 2);
  const timeRef = useRef(0);

  const [px, py, pz] = item.position;
  const [ux, uy, uz] = item.up;

  // Per-frame animation: float up/down along the surface normal and spin around it.
  useFrame((_, delta) => {
    if (!groupRef.current) return;
    timeRef.current += delta;

    // 표면 법선 방향으로 float
    _floatOffset.set(ux, uy, uz).multiplyScalar(
      Math.sin(timeRef.current * FLOAT_SPEED + phase) * FLOAT_AMP
    );
    groupRef.current.position.set(
      px + _floatOffset.x,
      py + _floatOffset.y,
      pz + _floatOffset.z,
    );

    // 표면 법선 기준 spin
    groupRef.current.rotateOnWorldAxis(
      _floatOffset.set(ux, uy, uz).normalize(),
      SPIN_SPEED * delta,
    );
  });

  // Look up the display color for this item's type.
  const color = ITEM_COLORS[item.type];
  const scale = ITEM_SCALES[item.type];
  const isEnemyDrop = item.type === 'DUMMY_DROP' || item.type === 'DUMMY_DROP_ELITE';

  return (
    <group ref={groupRef} position={[px, py, pz]} scale={scale}>
      {/* 메인 큐브 */}
      <mesh castShadow>
        <boxGeometry args={[1.6, 1.6, 1.6]} />
        <StandardNodeMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.6}
          roughness={0.2}
          metalness={0.5}
        />
      </mesh>
      {/* 외곽 와이어프레임 링 */}
      <mesh>
        <boxGeometry args={[2.0, 2.0, 2.0]} />
        <meshBasicMaterial color={color} wireframe transparent opacity={0.35} />
      </mesh>
      {/* 포인트 라이트로 주변 밝히기 */}
      {!isEnemyDrop && <pointLight color={color} intensity={6} distance={8} decay={2} />}
    </group>
  );
}
