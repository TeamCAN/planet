import { useLayoutEffect, type RefObject } from 'react';
import { type World } from 'koota';
import { World as RapierWorld } from "@dimforge/rapier3d-compat";
import * as THREE from 'three';
import { getPlanetSourcePosition, setPlanetSourcePosition } from '@/global/utils/planetSourcePositions';
import { scheduleLoadingTask } from '@/global/utils/loadingScheduler';

// 다른 컴포넌트가 렌더링될 수 있도록 지연 실행
export function usePlanetInitialSnap(
  groupRef: RefObject<THREE.Group>,
  _world: World,
  rapierWorld: RapierWorld
) {
    // 다른 컴포넌트 배치 후 최초 원본 위치 기록
    useLayoutEffect(() => {
      return scheduleLoadingTask(() => {
        if (!rapierWorld || !groupRef.current?.children[0]) return;

        const target = groupRef.current.children[0];
        if (!getPlanetSourcePosition(target)) {
          setPlanetSourcePosition(target, target.position.clone());
        }
      });
    }, [groupRef, rapierWorld]);
}
