import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { StandardNodeMaterial } from '@/features/graphic/materials/StandardNodeMaterial';
import { ITEM_COLORS, ITEM_GLOW_SCALE, ITEM_SIZE } from '../constants';
import { getGlowTexture } from '../utils/createGlowTexture';
import type { ItemType } from '../types';

export type ItemBatchReadyHandler = (
  type: ItemType,
  body: THREE.InstancedMesh | null,
  glow: THREE.InstancedMesh | null,
) => void;

interface ItemTypeBatchProps {
  type: ItemType;
  capacity: number;
  onReady: ItemBatchReadyHandler;
}

/**
 * 한 아이템 타입의 인스턴스 배치.
 *
 * 본체 큐브 1드로우 + 가산 블렌딩 글로우 빌보드 1드로우로 끝난다.
 * 예전 구현은 아이템마다 동적 pointLight를 켰는데, 이 프로젝트엔 블룸 패스가 없어
 * 발광을 라이트로 흉내 내던 것이었다. 빌보드 쪽이 라이트 0개로 같은 인상을 준다.
 */
export function ItemTypeBatch({ type, capacity, onReady }: ItemTypeBatchProps) {
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const glowRef = useRef<THREE.InstancedMesh>(null);
  const color = ITEM_COLORS[type];

  useEffect(() => {
    const body = bodyRef.current;
    const glow = glowRef.current;

    // ItemField가 행렬을 채우기 전까지는 아무것도 그리지 않는다.
    for (const mesh of [body, glow]) {
      if (!mesh) continue;
      mesh.count = 0;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }

    onReady(type, body, glow);
    return () => onReady(type, null, null);
  }, [capacity, onReady, type]);

  return (
    <>
      <instancedMesh
        ref={bodyRef}
        args={[undefined, undefined, capacity]}
        castShadow
        frustumCulled={false}
      >
        <boxGeometry args={[ITEM_SIZE, ITEM_SIZE, ITEM_SIZE]} />
        <StandardNodeMaterial
          color={color}
          emissive={color}
          emissiveIntensity={1.4}
          roughness={0.25}
          metalness={0.45}
        />
      </instancedMesh>
      <instancedMesh
        ref={glowRef}
        args={[undefined, undefined, capacity]}
        frustumCulled={false}
      >
        <planeGeometry args={[ITEM_GLOW_SCALE, ITEM_GLOW_SCALE]} />
        <meshBasicMaterial
          map={getGlowTexture()}
          color={color}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </instancedMesh>
    </>
  );
}
