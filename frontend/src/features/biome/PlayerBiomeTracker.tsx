import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import type * as THREE from 'three';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { IsPlayer } from '@/core/traits/IsPlayer';
import Geometry from '@/features/planet/Geometry';
import { BiomeId } from './types';
import { getSharedTerrainSurfaceIndex, type TerrainSurfaceSample } from '@/features/planet/terrainSurfaceIndex';
import { biomeManager } from './BiomeManager';
import { isCpuFrameProfilerActive, recordCpuSection } from '@/global/utils/cpuFrameProfiler';

const CHECK_INTERVAL_SECONDS = 0.25;

export default function PlayerBiomeTracker({ terrain }: { terrain?: readonly THREE.BufferGeometry[] }) {
  const world = useWorld();
  const lastCheckedAt = useRef(0);

  const surfaceIndex = useMemo(() => {
    const chunks = terrain ?? new Geometry().snowyPlanetGeometry;
    return getSharedTerrainSurfaceIndex(chunks);
  }, [terrain]);
  const sample = useRef<TerrainSurfaceSample>({ position: [0, 0, 0], normal: [0, 0, 0], triangleRef: -1, biomeId: BiomeId.Snow, biomeWeights: [1, 0, 0, 0] });

  useFrame(({ clock }, delta) => {
    const now = clock.elapsedTime;
    if (now - lastCheckedAt.current >= CHECK_INTERVAL_SECONDS) {
      const profiling = isCpuFrameProfilerActive();
      const startedAt = profiling ? performance.now() : 0;
      lastCheckedAt.current = now;

      world.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
        const position = character.position;
        const radius = Math.hypot(position.x, position.y, position.z);
        if (radius === 0) return;
        const hit = surfaceIndex.sampleInto(position.x, position.y, position.z, radius, sample.current);
        if (!hit) return;
        biomeManager.transitionTo(hit.biomeId, world);
      });
      if (profiling) recordCpuSection('Biome terrain raycast', performance.now() - startedAt);
    }

    biomeManager.update(world, delta);
  });

  return null;
}
