import type { World } from 'koota';
import * as THREE from 'three';
import { SnowballHit } from '@/core/events/SnowballHit';
import { NetworkRef } from '@/core/traits/NetworkRef';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { SnowballRef } from '@/core/traits/SnowballRef';
import { useSnowballStore } from '@/features/snowball/stores/useSnowballStore';
import { snowballSettings } from '@/features/snowball/constants';
import { calcRemoteHitDamage } from '@/features/snowball/utils/calcRemoteHitDamage';
import { consumePredictedKnockback, markConfirmedKnockback } from '@/features/snowball/systems/predictedKnockback';
import { calculateSnowballScore } from '@/features/snowball/score';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';

const _hitPos = new THREE.Vector3();
const _knockbackDir = new THREE.Vector3();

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
            const snowballStore = useSnowballStore.getState();
            if (hit.wasDashing && snowballStore.invulnerableUntil <= Date.now()) {
                snowballStore.startInvulnerability();
                // 반지름 감소는 기존 snowballSync 틱으로 자동 브로드캐스트되어 상대 화면에도 반영된다.
                world.query(SnowballRef).updateEach(([snowball]) => {
                    const previousRadius = snowball.radius;
                    const damage = calcRemoteHitDamage(snowball.radius);
                    if (damage <= 0) return;

                    const updatedRadius = Math.max(snowballSettings.initialRadius, snowball.radius - damage);
                    if (updatedRadius === snowball.radius) return;

                    snowball.rollingTime = Math.max(0, (updatedRadius - snowballSettings.initialRadius) / snowballSettings.growthFactor);
                    snowball.radius = updatedRadius;
                    snowball.lastDamage = damage;
                    useSnowballStore.getState().setRadius(updatedRadius);

                    const lostSnowScore = Math.max(
                        0,
                        calculateSnowballScore(previousRadius) - calculateSnowballScore(updatedRadius),
                    );
                    const networkState = useNetworkStore.getState();
                    const createdAt = Date.now();
                    networkState.requestSnowImpactHillCreate?.({
                        id: `${networkState.playerId || 'local'}:player-hit:${createdAt}:${Math.random().toString(36).slice(2)}`,
                        position: { x: hit.hitPosition.x, y: hit.hitPosition.y, z: hit.hitPosition.z },
                        sourceScore: lostSnowScore,
                        createdAt,
                    });
                });

                // 피격 반대쪽 접선 방향으로 충격 속도 추가
                const knockbackSpeed = snowballSettings.remoteHitKnockbackSpeed;
                const alreadyKnockedBack = consumePredictedKnockback(hit.ownerPeerId);
                world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
                    if (alreadyKnockedBack) return;
                    const currentPos = ctrl.characterRigidBody.translation();
                    _hitPos.set(hit.hitPosition.x, hit.hitPosition.y, hit.hitPosition.z);
                    _knockbackDir.set(hit.direction.x, hit.direction.y, hit.direction.z).projectOnPlane(ctrl.up);
                    if (_knockbackDir.lengthSq() < 0.000001) {
                        _knockbackDir.set(currentPos.x, currentPos.y, currentPos.z).sub(_hitPos).projectOnPlane(ctrl.up);
                    }
                    if (_knockbackDir.lengthSq() < 0.000001) {
                        _knockbackDir.set(1, 0, 0).projectOnPlane(ctrl.up);
                        if (_knockbackDir.lengthSq() < 0.000001) _knockbackDir.set(0, 0, 1).projectOnPlane(ctrl.up);
                    }
                    _knockbackDir.normalize();

                    ctrl.knockbackVelocity.addScaledVector(_knockbackDir, knockbackSpeed);
                    markConfirmedKnockback(hit.ownerPeerId);
                });

                // TODO: 피격 이펙트(화면 흔들림 등)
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
