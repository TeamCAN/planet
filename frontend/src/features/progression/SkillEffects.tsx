import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGrenadeFxStore } from '@/features/weapon/stores/useGrenadeFxStore';
import { clearSkillEffects, drainSkillEffects } from './skillEffectQueue';
import { dronePositions, noteDroneCast } from './droneRegistry';
import type { SkillCast } from './types';

interface Effect { event: SkillCast; started: number; duration: number }
const CAPACITY = 64;
const WAVE_CAPACITY = CAPACITY * 4;
const EFFECT_MS = 500;
// 불 장판은 서버가 알려준 지속시간 동안 남지만, 너무 긴 값은 자른다.
const MAX_INFERNO_MS = 15000;
const axis = new THREE.Vector3(0, 1, 0);
const WAVE_COLORS: Record<SkillCast['skillId'], string> = {
  ARC_BOLT: '#8bbcff', PULSE: '#8bbcff', SHIELD: '#7fffcf', ROCKET: '#ffb060', SLASH: '#c8f6ff',
  FRENZY: '#ff5a3c', INFERNO: '#ff7a1f', CRIT: '#ff2e4d', WAVE: '#e8fbff',
  SHIELD_HIT: '#ffffff', SHIELD_BREAK: '#9ff6ff', RUSH: '#ffe066',
  GRENADE_FLASH: '#ffffff', GRENADE_FROST: '#9fdcff', GRENADE_BLAST: '#ff9a3c',
};
// 구체(ShieldBubbles)나 상태로만 보여주는 이벤트는 퍼지는 고리를 그리지 않는다.
const NO_WAVE = new Set<SkillCast['skillId']>(['SHIELD_HIT', 'RUSH']);

function durationOf(event: SkillCast) {
  if (event.skillId === 'INFERNO') return Math.min(MAX_INFERNO_MS, Math.max(EFFECT_MS, event.targets[0]?.x ?? EFFECT_MS));
  // 광폭 고리는 서버가 250ms마다 새로 보내므로 짧게 겹친다.
  if (event.skillId === 'FRENZY') return 300;
  return EFFECT_MS;
}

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
    effects.current = effects.current.filter(fx => now - fx.started < fx.duration);
    for (const event of drainSkillEffects()) {
      effects.current.push({ event, started: now, duration: durationOf(event) });
      if (event.skillId === 'ARC_BOLT' || event.skillId === 'PULSE') noteDroneCast(event.playerId, now);
      // 로켓 폭발은 수류탄과 같은 섬광을 함께 쓴다.
      if (event.skillId === 'ROCKET') useGrenadeFxStore.getState().addExplosion(event.origin);
    }
    if (effects.current.length > CAPACITY) effects.current.splice(0, effects.current.length - CAPACITY);
    const { dummy, start, end, direction, color } = scratch.current;
    let beamCount = 0, waveCount = 0;
    const putWave = (skillId: SkillCast['skillId'], fade: number) => {
      if (waveCount === WAVE_CAPACITY) return;
      dummy.updateMatrix(); waves.current!.setMatrixAt(waveCount, dummy.matrix);
      color.set(WAVE_COLORS[skillId] ?? WAVE_COLORS.PULSE).multiplyScalar(fade);
      waves.current!.setColorAt(waveCount++, color);
    };
    for (const { event, started, duration } of effects.current) {
      if (NO_WAVE.has(event.skillId)) continue;
      const age = (now - started) / duration;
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
      } else if (event.skillId === 'CRIT') {
        // 치명타가 터진 자리마다 붉은 섬광
        for (const target of event.targets) {
          dummy.position.set(target.x, target.y, target.z); dummy.quaternion.identity();
          dummy.scale.setScalar(.6 + 1.4 * age);
          putWave('CRIT', 1 - age);
        }
      } else if (event.skillId === 'INFERNO') {
        // 지면에 납작하게 깔린 불 장판. 꺼지기 직전에만 흐려진다.
        dummy.position.copy(start);
        dummy.quaternion.setFromUnitVectors(axis, direction.copy(start).normalize());
        const flicker = 1 + Math.sin(now * .02 + started) * .04;
        dummy.scale.set(event.radius * flicker, .35, event.radius * flicker);
        putWave('INFERNO', Math.min(1, (1 - age) * 4) * (.8 + Math.sin(now * .03) * .2));
      } else {
        dummy.position.copy(start); dummy.quaternion.identity();
        dummy.scale.setScalar(event.skillId === 'SHIELD' ? 2 * (1 + .2 * age)
          : event.skillId === 'FRENZY' ? event.radius * (.85 + .15 * age) : Math.max(.1, event.radius * age));
        putWave(event.skillId, 1 - age);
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
    <instancedMesh ref={waves} args={[undefined, undefined, WAVE_CAPACITY]} count={0} frustumCulled={false}>
      <sphereGeometry args={[1, 18, 12]} /><meshBasicMaterial wireframe transparent opacity={.45} depthWrite={false} toneMapped={false} />
    </instancedMesh>
  </>;
}
