import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { IsPlayer } from '@/core/traits/IsPlayer';
import Geometry from '@/features/planet/Geometry';
import { getBiomeAtIntersection } from './biomeQuery';
import { biomeManager } from './BiomeManager';
import { isCpuFrameProfilerActive, recordCpuSection } from '@/global/utils/cpuFrameProfiler';

const CHECK_INTERVAL_SECONDS = 0.25;
const raycaster = new THREE.Raycaster();
const rayOrigin = new THREE.Vector3();
const rayDirection = new THREE.Vector3();

// Tracks the biome beneath the local player: throttled raycast against the terrain mesh
// classifies which biome is underfoot, and BiomeManager runs onEnter/onStay/onExit for it.
export default function PlayerBiomeTracker({ terrain }: { terrain?: readonly THREE.BufferGeometry[] }) {
  const world = useWorld();
  const lastCheckedAt = useRef(0);

  const terrainMeshes = useMemo(() => {
    const chunks = terrain ?? new Geometry().snowyPlanetGeometry;
    return chunks.map((chunk) => new THREE.Mesh(chunk));
  }, [terrain]);

  useFrame(({ clock }, delta) => {
    const now = clock.elapsedTime;
    if (now - lastCheckedAt.current >= CHECK_INTERVAL_SECONDS) {
      const profiling = isCpuFrameProfilerActive();
      const startedAt = profiling ? performance.now() : 0;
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
        if (!biome) return;

        biomeManager.transitionTo(biome.id, world);
      });
      if (profiling) recordCpuSection('Biome terrain raycast', performance.now() - startedAt);
    }

    biomeManager.update(world, delta);
  });

  return null;
}
