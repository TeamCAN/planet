import { useEffect, type RefObject } from 'react';
import { useWorld } from 'koota/react';
import type * as THREE from 'three';
import { ThreeRef } from '@/core/traits/ThreeRef';
import { ReceivesPlanetLightBounce } from '@/core/traits/ReceivesPlanetLightBounce';

export function usePlanetLightBounceEntity<T extends THREE.Object3D>(
  objectRef: RefObject<T | null>,
): void {
  const world = useWorld();

  useEffect(() => {
    const object = objectRef.current;
    if (!object) return;

    const entity = world.spawn(
      ThreeRef(object),
      ReceivesPlanetLightBounce(),
    );
    return () => entity.destroy();
  }, [objectRef, world]);
}
