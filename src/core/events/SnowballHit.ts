import { trait } from 'koota';

/**
 * 눈덩이 충돌 이벤트 trait
 *
 * 충돌이 발생한 프레임에 world.spawn()으로 엔티티를 생성하고,
 * processSnowballHits 시스템이 처리한 뒤 entity.destroy()로 제거한다.
 *
 * - targetPeerId가 있으면 플레이어 피격
 * - targetPeerId가 없으면 지형/오브젝트 충돌
 */
export const SnowballHit = trait(() => ({
    ownerPeerId: '',
    targetPeerId: '',
    hitPosition: { x: 0, y: 0, z: 0 },
    impactRadius: 0,
    timestamp: 0,
}));
