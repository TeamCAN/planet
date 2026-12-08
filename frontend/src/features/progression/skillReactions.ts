import * as THREE from 'three';
import { useCameraStore } from '@/features/camera/stores/useCameraStore';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { startMovementBurst } from '@/features/player/movementBurst';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import type { SkillCast } from './types';

/**
 * 서버 스킬 이벤트 가운데 플레이어 몸과 화면에 닿는 것들. 이동과 시야는 클라이언트가 가지므로,
 * 서버는 범위와 세기만 알리고 각 클라이언트가 자기 플레이어에게 적용한다.
 */

// 보호막: 모든 플레이어의 구체를 그리고 내 HUD에 남은 양을 보여준다.
export interface ShieldState { until: number; hp: number; max: number; hitAt: number }
export const shields = new Map<string, ShieldState>();

export const localEffects = {
  rushStacks: 0, rushUntil: 0,
  flashFrom: 0, flashUntil: 0,
  frostUntil: 0, frostSlow: 0,
  // 폭발탄에 맞아 다음 이동 프레임에 적용할 도약 속도(0이면 없음)
  launchVelocity: 0,
};

// 섬광은 폭발을 정면으로 볼수록 길게 눈이 먼다. 등지고 있으면 이 정도만 남는다.
const FLASH_BEHIND_SHARE = 0.25;
const BLAST_PUSH_DISTANCE = 4;
const BLAST_PUSH_MS = 250;

const _center = new THREE.Vector3();
const _self = new THREE.Vector3();
const _toBlast = new THREE.Vector3();
const _view = new THREE.Vector3();

export function rushSpeedMultiplier(now: number, perStack: number) {
  return now < localEffects.rushUntil ? 1 + perStack * localEffects.rushStacks : 1;
}
export function frostSpeedMultiplier(now: number) {
  return now < localEffects.frostUntil ? 1 - localEffects.frostSlow : 1;
}

export function applySkillReaction(event: SkillCast) {
  const now = performance.now();
  const localId = useNetworkStore.getState().playerId || 'local';
  const data = event.targets[0];
  switch (event.skillId) {
    case 'SHIELD': case 'SHIELD_HIT':
      if (!data) return;
      shields.set(event.playerId, {
        until: now + data.x, hp: data.y, max: data.z,
        hitAt: event.skillId === 'SHIELD_HIT' ? now : shields.get(event.playerId)?.hitAt ?? 0,
      });
      return;
    case 'SHIELD_BREAK':
      shields.delete(event.playerId);
      return;
    case 'RUSH':
      if (event.playerId !== localId || !data) return;
      localEffects.rushStacks = data.x;
      localEffects.rushUntil = now + data.y;
      return;
    case 'GRENADE_FLASH': case 'GRENADE_FROST': case 'GRENADE_BLAST':
      reactToGrenade(event, localId, now);
      return;
    default:
  }
}

function reactToGrenade(event: SkillCast, localId: string, now: number) {
  const data = event.targets[0];
  if (!data) return;
  const [x, y, z] = usePlayerStatsStore.getState().position;
  _self.set(x, y, z);
  _center.set(event.origin.x, event.origin.y, event.origin.z);
  if (_self.distanceTo(_center) > event.radius) return;
  // 섬광과 빙결은 던진 사람을 피한다. 폭발탄은 던진 사람도 날려 수류탄 점프를 할 수 있다.
  if (event.skillId !== 'GRENADE_BLAST' && event.playerId === localId) return;
  if (event.skillId === 'GRENADE_FLASH') {
    const camera = useCameraStore.getState().basicCameraRef;
    let facing = 1;
    if (camera) {
      camera.getWorldDirection(_view);
      _toBlast.subVectors(_center, camera.position).normalize();
      // 정면(1)에서 등짐(-1)까지 비율을 0~1로 바꾼다.
      facing = Math.max(0, _view.dot(_toBlast));
    }
    const duration = data.x * (FLASH_BEHIND_SHARE + (1 - FLASH_BEHIND_SHARE) * facing);
    localEffects.flashFrom = now;
    localEffects.flashUntil = Math.max(localEffects.flashUntil, now + duration);
    return;
  }
  if (event.skillId === 'GRENADE_FROST') {
    localEffects.frostUntil = now + data.x;
    localEffects.frostSlow = data.y;
    return;
  }
  // 폭발탄: 폭발 반대쪽으로 밀리며 위로 뜬다.
  localEffects.launchVelocity = data.y;
  _toBlast.subVectors(_self, _center);
  startMovementBurst(_toBlast, BLAST_PUSH_DISTANCE, BLAST_PUSH_MS);
}

export function clearSkillReactions() {
  shields.clear();
  Object.assign(localEffects, { rushStacks: 0, rushUntil: 0, flashFrom: 0, flashUntil: 0, frostUntil: 0, frostSlow: 0, launchVelocity: 0 });
}
