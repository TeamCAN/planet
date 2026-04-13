import { trait } from 'koota';
import type { Entity } from 'koota';

/**
 * 눈덩이 충돌 이벤트 trait
 *
 * 충돌이 발생한 프레임에 world.spawn()으로 엔티티를 생성하고,
 * processOffensiveHit / processDefensiveHit 시스템이 각자 처리한 뒤
 * 양쪽 모두 완료되면 entity.destroy()로 제거한다.
 *
 * - targetEntity가 있으면 플레이어(NetworkRef) 피격
 * - targetEntity가 없으면 지형/오브젝트 충돌 → targetProcessed를 true로 초기화
 */
export const SnowballHit = trait(() => ({
    ownerEntity: null as Entity | null,
    targetEntity: null as Entity | null,
    hitPosition: { x: 0, y: 0, z: 0 },
    impactRadius: 0,
    timestamp: 0,
    ownerProcessed: false,
    targetProcessed: false,
}));
