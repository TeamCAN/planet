import type { World } from 'koota';
import { SnowballHit } from '@/core/events/SnowballHit';
import { NetworkRef } from '@/core/traits/NetworkRef';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';

/**
 * 눈덩이 충돌 — 피격자(target) 측 처리 시스템
 *
 * ① targetEntity가 NetworkRef인 경우: 내 눈덩이가 원격 플레이어를 타격
 *    → 네트워크 피격 알림 송신 등 공격 결과 처리
 *
 * ② targetEntity가 IsPlayer인 경우: 상대방 눈덩이(RemoteSnowball)가 로컬 플레이어를 타격
 *    → 피격 이펙트, 데미지 처리 등 수비 결과 처리
 *
 * 처리 완료 후 targetProcessed 플래그를 세우고,
 * ownerProcessed까지 완료된 경우 이벤트 엔티티를 제거한다.
 */
export function processDefensiveHit(world: World) {
    world.query(SnowballHit).updateEach(([hit], hitEntity) => {
        if (hit.targetProcessed) return;

        if (hit.targetEntity?.has(NetworkRef)) {
            // ① 내 눈덩이가 원격 플레이어를 타격
            const targetInfo = hit.targetEntity.get(NetworkRef);
            // TODO: 네트워크 피격 알림 송신
            console.log(
                `[DefensiveHit] 원격 플레이어 피격: ${targetInfo?.peerId}`,
                `| 크기: ${hit.impactRadius.toFixed(2)}`,
                `| 위치:`, hit.hitPosition,
            );
        } else if (hit.targetEntity?.has(IsPlayer)) {
            // ② 상대방 눈덩이가 로컬 플레이어를 타격
            const { isInvincible } = usePlayerStatsStore.getState();
            if (isInvincible) {
                // 대쉬 중 무적 — 피격 무시
            } else {
                // TODO: 피격 이펙트(화면 흔들림 등), 체력 감소
                console.log(
                    '[DefensiveHit] 로컬 플레이어 피격',
                    `| 크기: ${hit.impactRadius.toFixed(2)}`,
                    `| 위치:`, hit.hitPosition,
                );
            }
        }

        hit.targetProcessed = true;
        if (hit.ownerProcessed) hitEntity.destroy();
    });
}
