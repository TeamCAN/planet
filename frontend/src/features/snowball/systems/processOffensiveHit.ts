import type { World } from 'koota';
import * as THREE from 'three';
import { SnowballHit } from '@/core/events/SnowballHit';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { useNetworkStore } from '@/features/network/usePeerNetwork';
import {
    getSnowImpactHillHeight,
    getSnowImpactHillRadiusFromScore,
    getSnowImpactHillScore,
    getSnowImpactHillThickness,
    useSnowImpactHillStore,
} from '@/features/planet/snow';
import { useSnowballStore } from '@/features/snowball/stores/useSnowballStore';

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
            if (hit.targetEntity) {
                // TODO: 점수 계산, 피격 피드백(카메라 흔들림 등) 적용
                console.log(
                    '[OffensiveHit] 플레이어 피격 성공',
                    `| 크기: ${hit.impactRadius.toFixed(2)}`,
                    `| 위치:`, hit.hitPosition,
                );
            } else {
                const score = getSnowImpactHillScore(hit.impactRadius);
                const height = getSnowImpactHillHeight(score);
                const radius = getSnowImpactHillRadiusFromScore(score);
                const thickness = getSnowImpactHillThickness(score);
                const position = new THREE.Vector3(hit.hitPosition.x, hit.hitPosition.y, hit.hitPosition.z);
                const sourcePeerId = useNetworkStore.getState().peerId;
                const hillId = `${sourcePeerId || 'local'}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
                useSnowImpactHillStore.getState().addHill(
                    position,
                    radius,
                    height,
                    thickness,
                    score,
                    hillId,
                );
                useSnowballStore.getState().addBonusScore(score);
                useNetworkStore.getState().syncSnowImpactHill?.({
                    id: hillId,
                    position: { x: position.x, y: position.y, z: position.z },
                    radius,
                    height,
                    thickness,
                    score,
                    sourcePeerId,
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
