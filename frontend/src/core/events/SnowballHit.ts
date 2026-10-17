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
    ownerPeerId: '',
    targetEntity: null as Entity | null,
    hitPosition: { x: 0, y: 0, z: 0 },
    direction: { x: 0, y: 0, z: 0 },
    impactRadius: 0,
    // 공격자 눈덩이가 피격 직전 얼마나 빠르게 움직이고 있었는지(월드 단위/초). 공격자 쪽에서
    // 네트워크로 직접 보고한 실제 값(SnowballSyncPayload.velocity)이며, 그 필드가 없는
    // 구버전/테스트 더미 페이로드일 때만 위치 변화로 역산한 근사값으로 대체된다.
    impactSpeed: 0,
    // 공격자가 피격 직전 대쉬 중이었는지 — 마찬가지로 네트워크로 직접 보고된 실제 값이며,
    // 속도 임계치로 추정하지 않는다.
    wasDashing: false,
    authoritativeKnockback: false,
    timestamp: 0,
    ownerProcessed: false,
    targetProcessed: false,
}));
