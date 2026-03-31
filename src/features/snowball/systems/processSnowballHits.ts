import type { World } from 'koota';
import { SnowballHit } from '@/core/events/SnowballHit';

/**
 * 눈덩이 충돌 이벤트를 처리하는 시스템
 *
 * SnowballHit trait을 가진 엔티티를 쿼리해 반응을 처리하고,
 * 처리 완료 후 엔티티를 제거한다 (1프레임 이벤트 소비 패턴).
 *
 * 추후 이 함수에서:
 * - 피격 이펙트 재생
 * - 점수 계산
 * - 네트워크 피격 알림 송신 (SendSnowballHit 이벤트 추가 방식으로 확장)
 * 등을 처리한다.
 */
export function processSnowballHits(world: World) {
    world.query(SnowballHit).updateEach(([hit], entity) => {
        if (hit.targetPeerId) {
            // 플레이어 피격
            console.log(
                `[SnowballHit] ${hit.ownerPeerId} → ${hit.targetPeerId}`,
                `| 크기: ${hit.impactRadius.toFixed(2)}`,
                `| 위치:`, hit.hitPosition,
            );
        } else {
            // 지형 / 오브젝트 충돌
            console.log(
                `[SnowballHit] 지형 충돌`,
                `| 크기: ${hit.impactRadius.toFixed(2)}`,
                `| 위치:`, hit.hitPosition,
            );
        }

        // 이벤트 소비 — 다음 프레임에 다시 처리되지 않도록 엔티티 제거
        entity.destroy();
    });
}
