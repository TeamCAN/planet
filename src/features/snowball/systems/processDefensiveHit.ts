import type { World } from 'koota';
import { SnowballHit } from '@/core/events/SnowballHit';
import { NetworkRef } from '@/core/traits/NetworkRef';

/**
 * 눈덩이 충돌 — 피격자(target) 측 처리 시스템
 *
 * targetEntity가 NetworkRef를 가진 경우 (= 원격 플레이어 피격)에 대해
 * 피격자에게 적용되어야 할 로직을 처리한다.
 *
 * 처리 완료 후 targetProcessed 플래그를 세우고,
 * ownerProcessed까지 완료된 경우 이벤트 엔티티를 제거한다.
 */
export function processDefensiveHit(world: World) {
    world.query(SnowballHit).updateEach(([hit], hitEntity) => {
        if (hit.targetProcessed) return;

        if (hit.targetEntity?.has(NetworkRef)) {
            const targetInfo = hit.targetEntity.get(NetworkRef);
            // TODO: 네트워크 피격 알림 송신, 피격 이펙트 재생 등
            console.log(
                `[DefensiveHit] 원격 플레이어 피격: ${targetInfo?.peerId}`,
                `| 크기: ${hit.impactRadius.toFixed(2)}`,
                `| 위치:`, hit.hitPosition,
            );
        }

        hit.targetProcessed = true;
        if (hit.ownerProcessed) hitEntity.destroy();
    });
}
