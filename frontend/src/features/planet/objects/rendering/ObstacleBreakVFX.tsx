import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { ObstacleBreakEmitter } from '@/features/effects/ObstacleBreakEmitter';
import { obstacleBreakVFXSettings } from '@/features/effects/constants';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { useBrokenObstacleStore } from '../stores/useBrokenObstacleStore';
import type { ColliderPosition } from './objectColliderStream';

interface ObstacleBreakVFXProps {
  readonly getBounds: (id: string) => { position: ColliderPosition; radius: number } | undefined;
}

const _center = new THREE.Vector3();

/** 새로 부서진 장애물(로컬/원격 모두) 위치에서 눈가루와 파편을 터뜨린다. */
export function ObstacleBreakVFX({ getBounds }: ObstacleBreakVFXProps) {
  const snow = useMemo(() => new ObstacleBreakEmitter(obstacleBreakVFXSettings.snow), []);
  const debris = useMemo(() => new ObstacleBreakEmitter(obstacleBreakVFXSettings.debris), []);
  useEffect(() => () => {
    snow.dispose();
    debris.dispose();
  }, [snow, debris]);

  useEffect(() => {
    let previous = useBrokenObstacleStore.getState().brokenUntil;
    return useBrokenObstacleStore.subscribe(({ brokenUntil }) => {
      const player = usePlayerStatsStore.getState().position;
      for (const id in brokenUntil) {
        if (id in previous) continue;
        const bounds = getBounds(id);
        if (!bounds) continue;
        _center.fromArray(bounds.position);
        const distance = Math.hypot(_center.x - player[0], _center.y - player[1], _center.z - player[2]);
        if (distance > obstacleBreakVFXSettings.maxVisibleDistance) continue;
        snow.burst(_center, bounds.radius);
        debris.burst(_center, bounds.radius);
      }
      previous = brokenUntil;
    });
  }, [debris, getBounds, snow]);

  useFrame((_, delta) => {
    snow.update(delta);
    debris.update(delta);
  });

  // 위치를 매 프레임 직접 갱신하고 바운딩 스피어를 다시 계산하지 않으므로 컬링을 끈다
  return (
    <>
      <points geometry={snow.geometry} material={snow.material} frustumCulled={false} />
      <points geometry={debris.geometry} material={debris.material} frustumCulled={false} />
    </>
  );
}
