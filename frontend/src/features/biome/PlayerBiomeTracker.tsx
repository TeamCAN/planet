import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { IsPlayer } from '@/core/traits/IsPlayer';
import Geometry from '@/features/planet/Geometry';
import { getBiomeAtIntersection } from './BiomeQuery';

const CHECK_INTERVAL_SECONDS = 0.25;
const raycaster = new THREE.Raycaster();
const rayOrigin = new THREE.Vector3();
const rayDirection = new THREE.Vector3();

/**
 * Tracks the biome beneath the local player.
 *
 * Currently logs biome transitions for debugging. This is also the integration
 * point for persisting the current biome to a store or an ECS trait later.
 */
export default function PlayerBiomeTracker() {
  const world = useWorld();
  const currentBiomeKey = useRef<string | undefined>(undefined);
  const lastCheckedAt = useRef(0);

  const terrainMeshes = useMemo(() => {
    const geometry = new Geometry();
    return geometry.snowyPlanetGeometry.map((chunk) => new THREE.Mesh(chunk));
  }, []);

  useFrame(({ clock }) => {
    const now = clock.getElapsedTime();
    if (now - lastCheckedAt.current < CHECK_INTERVAL_SECONDS) return;
    lastCheckedAt.current = now;

    world.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
      const position = character.position;
      rayOrigin.set(position.x, position.y, position.z);
      if (rayOrigin.lengthSq() === 0) return;

      rayDirection.copy(rayOrigin).normalize().negate();
      raycaster.set(rayOrigin, rayDirection);

      const hit = raycaster.intersectObjects(terrainMeshes, false)[0];
      if (!hit) return;

      const biome = getBiomeAtIntersection(hit);
      if (!biome || biome.key === currentBiomeKey.current) return;

      currentBiomeKey.current = biome.key;
      console.log(`[Biome] Player entered: ${biome.name}`, {
        id: biome.id,
        key: biome.key,
        snowAmount: biome.snowAmount,
      });
    });
  });

  return null;
}
