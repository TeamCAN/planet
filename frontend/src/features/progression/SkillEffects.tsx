import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGrenadeFxStore } from '@/features/weapon/stores/useGrenadeFxStore';
import { clearSkillEffects, drainSkillEffects } from './skillEffectQueue';
import { dronePositions, noteDroneCast } from './droneRegistry';
import type { SkillCast } from './types';

interface Effect { event: SkillCast; started: number }
const CAPACITY = 64;
const axis = new THREE.Vector3(0, 1, 0);
const WAVE_COLORS: Record<SkillCast['skillId'], string> = {
  ARC_BOLT: '#8bbcff', PULSE: '#8bbcff', SHIELD: '#7fffcf', ROCKET: '#ffb060', SLASH: '#c8f6ff',
};

/** Fixed instance pools keep simultaneous skill casts from allocating scene nodes. */
export function SkillEffects() {
  const beams = useRef<THREE.InstancedMesh>(null);
  const waves = useRef<THREE.InstancedMesh>(null);
  const effects = useRef<Effect[]>([]);
  const scratch = useRef({ dummy: new THREE.Object3D(), start: new THREE.Vector3(), end: new THREE.Vector3(), direction: new THREE.Vector3(), color: new THREE.Color() });
  useEffect(() => () => { clearSkillEffects(); }, []);
  useFrame(() => {
    if (!beams.current || !waves.current) return;
    const now = performance.now();
    effects.current = effects.current.filter(fx => now - fx.started < 500);
    for (const event of drainSkillEffects()) {
      effects.current.push({ event, started: now });
      if (event.skillId === 'ARC_BOLT' || event.skillId === 'PULSE') noteDroneCast(event.playerId, now);
      // 로켓 폭발은 수류탄과 같은 섬광을 함께 쓴다.
      if (event.skillId === 'ROCKET') useGrenadeFxStore.getState().addExplosion(event.origin);
    }
    if (effects.current.length > CAPACITY) effects.current.splice(0, effects.current.length - CAPACITY);
    const { dummy, start, end, direction, color } = scratch.current;
    let beamCount = 0, waveCount = 0;
    for (const { event, started } of effects.current) {
      const age = (now - started) / 500;
      start.set(event.origin.x, event.origin.y, event.origin.z);
      // 전격탄은 플레이어가 아니라 곁에 뜬 드론에서 나간다.
      if (event.skillId === 'ARC_BOLT') start.copy(dronePositions.get(event.playerId) ?? start);
      if (event.skillId === 'ARC_BOLT' || event.skillId === 'SLASH') {
        // 질풍참은 돌진 경로 하나를 굵은 선으로 남긴다.
        const width = event.skillId === 'SLASH' ? .35 : .06;
        for (const target of event.targets.slice(0, 3)) {
          end.set(target.x, target.y, target.z);
          direction.subVectors(end, start);
          const length = direction.length();
          dummy.position.copy(start).add(end).multiplyScalar(.5);
          dummy.quaternion.setFromUnitVectors(axis, direction.normalize());
          dummy.scale.set(width * (1 - age), length, width * (1 - age));
          dummy.updateMatrix(); beams.current.setMatrixAt(beamCount++, dummy.matrix);
        }
      } else {
        dummy.position.copy(start); dummy.quaternion.identity();
        dummy.scale.setScalar(event.skillId === 'SHIELD' ? 2 * (1 + .2 * age) : Math.max(.1, event.radius * age));
        dummy.updateMatrix(); waves.current.setMatrixAt(waveCount, dummy.matrix);
        color.set(WAVE_COLORS[event.skillId] ?? WAVE_COLORS.PULSE).multiplyScalar(1 - age);
        waves.current.setColorAt(waveCount++, color);
      }
    }
    beams.current.count = beamCount; waves.current.count = waveCount;
    beams.current.instanceMatrix.needsUpdate = true; waves.current.instanceMatrix.needsUpdate = true;
    if (waves.current.instanceColor) waves.current.instanceColor.needsUpdate = true;
  });
  return <>
    <instancedMesh ref={beams} args={[undefined, undefined, CAPACITY * 3]} count={0} frustumCulled={false}>
      <cylinderGeometry args={[1, 1, 1, 5]} /><meshBasicMaterial color="#90ebff" transparent opacity={.85} depthWrite={false} toneMapped={false} />
    </instancedMesh>
    <instancedMesh ref={waves} args={[undefined, undefined, CAPACITY]} count={0} frustumCulled={false}>
      <sphereGeometry args={[1, 18, 12]} /><meshBasicMaterial wireframe transparent opacity={.45} depthWrite={false} toneMapped={false} />
    </instancedMesh>
  </>;
}
