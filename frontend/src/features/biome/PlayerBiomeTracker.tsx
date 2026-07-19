import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { IsPlayer } from '@/core/traits/IsPlayer';
import Geometry from '@/features/planet/Geometry';
import { getBiomeAtIntersection } from './BiomeQuery';
import { BiomeId } from './types';
import { biomeCatalog } from './biomeCatalog';
import { useSnowImpactHillStore } from '@/features/planet/snow';
import { useSnowballStore } from '@/features/snowball/stores/useSnowballStore';

const CHECK_INTERVAL_SECONDS = 0.25;
const IMPACT_HILL_FOOTPRINT_RADIUS = 1.2;
const IMPACT_HILL_INNER_RADIUS_RATIO = 0.75;
const IMPACT_HILL_OUTER_RADIUS_RATIO = 1.35;
const raycaster = new THREE.Raycaster();
const rayOrigin = new THREE.Vector3();
const rayDirection = new THREE.Vector3();
const tangentOffset = new THREE.Vector3();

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
      const impactHillBiome = biomeCatalog.get(BiomeId.ImpactHill);
      let enteredImpactHill = false;
      const hills = useSnowImpactHillStore.getState().hills;
      for (const hill of hills) {
        const hillUp = hill.position.clone().normalize();
        const innerRadius = hill.radius * IMPACT_HILL_INNER_RADIUS_RATIO;
        const outerRadius = hill.radius * IMPACT_HILL_OUTER_RADIUS_RATIO;
        tangentOffset.subVectors(hit.point, hill.position);
        tangentOffset.addScaledVector(hillUp, -tangentOffset.dot(hillUp));
        const distance = tangentOffset.length();
        const consumeInnerRadius = Math.max(0, innerRadius - IMPACT_HILL_FOOTPRINT_RADIUS);
        const consumeOuterRadius = outerRadius + IMPACT_HILL_FOOTPRINT_RADIUS;
        if (distance < consumeInnerRadius || distance > consumeOuterRadius) continue;

        const ringCenter = (innerRadius + outerRadius) * 0.5;
        const ringHalfWidth = Math.max(0.001, (outerRadius - innerRadius) * 0.5);
        const bandDistance = Math.abs(distance - ringCenter);
        const pressure = 1 - THREE.MathUtils.smoothstep(
          ringHalfWidth,
          ringHalfWidth + IMPACT_HILL_FOOTPRINT_RADIUS,
          bandDistance,
        );
        const score = pressure * (impactHillBiome.scorePerUnit ?? 0) * CHECK_INTERVAL_SECONDS;
        if (score > 0) useSnowballStore.getState().addBonusScore(score);
        enteredImpactHill = true;
      }

      const currentBiome = enteredImpactHill ? impactHillBiome : biome;
      if (!currentBiome || currentBiome.key === currentBiomeKey.current) return;

      currentBiomeKey.current = currentBiome.key;
      console.log(`[Biome] Player entered: ${currentBiome.name}`, {
        id: currentBiome.id,
        key: currentBiome.key,
        snowAmount: currentBiome.snowAmount,
        scorePerUnit: currentBiome.scorePerUnit,
      });
    });
  });

  return null;
}
