import type { World } from 'koota';
import { SnowballHit } from '@/core/events/SnowballHit';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { sound } from '@/features/audio/sound';

/**
 * 눈덩이 충돌 — 공격자(owner) 측 처리 시스템
 *
 * ownerEntity가 IsPlayer인 경우 (= 로컬 플레이어가 던진 눈덩이)에 대해
 * 공격자에게 적용되어야 할 로직을 처리한다.
 *
 * 처리 완료 후 ownerProcessed 플래그를 세우고,
 * targetProcessed까지 완료된 경우 이벤트 엔티티를 제거한다.
 */
export function processOffensiveHit(world: World) {
    world.query(SnowballHit).updateEach(([hit], hitEntity) => {
        if (hit.ownerProcessed) return;

        if (hit.ownerEntity?.has(IsPlayer)) {
            void sound.play('snowballHit', { volume: 0.7 });
            if (hit.targetEntity) {
                // TODO: 점수 계산, 피격 피드백(카메라 흔들림 등) 적용
                console.log(
                    '[OffensiveHit] 플레이어 피격 성공',
                    `| 크기: ${hit.impactRadius.toFixed(2)}`,
                    `| 위치:`, hit.hitPosition,
                );
            } else {
                const sourcePeerId = useNetworkStore.getState().playerId;
                const hillId = `${sourcePeerId || 'local'}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
                useNetworkStore.getState().requestSnowImpactHillCreate?.({
                    id: hillId,
                    position: { x: hit.hitPosition.x, y: hit.hitPosition.y, z: hit.hitPosition.z },
                    createdAt: Date.now(),
                });
                console.log(
                    '[OffensiveHit] 지형 충돌',
                    `| 크기: ${hit.impactRadius.toFixed(2)}`,
                    `| 위치:`, hit.hitPosition,
                );
            }
        }

        hit.ownerProcessed = true;
        if (hit.targetProcessed) hitEntity.destroy();
    });
}
