// planet/src/global/lifecycles/NetworkTick.tsx
import { useRef } from 'react';
import { useWorld } from "koota/react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { SnowballRef } from "@/core/traits/SnowballRef";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { usePlayerDeathStore } from "@/features/player/death";
import { usePlayerStatsStore } from "@/features/player/stores/usePlayerStatsStore";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { useLoadingStore } from "@/features/ui/stores/useLoadingStore";
import { NETWORK_UPDATE_INTERVAL } from "@/features/network/constants";
import { recoverCharacter, recoverSnowball } from '@/features/network/applyLocalRecovery';
import { resetBasicCameraState } from '@/core/systems/updateBasicCameraPosition';
import type { NetworkTransform, SnowballSyncPayload } from "@/features/network/types";
// 재사용을 위한 THREE 객체들 (성능 최적화)
const _vec3 = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const POSITION_EPSILON_SQ = 0.0004;
const ROTATION_DOT_THRESHOLD = 0.99999;
const RADIUS_EPSILON = 0.001;
// 서버 좌표 만료(1초) 전 정지 플레이어 위치 갱신
const NETWORK_HEARTBEAT_MS = 250;
const SNOWBALL_HEARTBEAT_MS = 1000;
const VELOCITY_EPSILON = 0.01;

function transformChanged(
    previous: NetworkTransform | null,
    position: NetworkTransform['position'],
    rotation: NetworkTransform['rotation'],
    isProne: boolean,
) {
    if (!previous || previous.isProne !== isProne) return true;
    const dx = previous.position.x - position.x;
    const dy = previous.position.y - position.y;
    const dz = previous.position.z - position.z;
    if (dx * dx + dy * dy + dz * dz > POSITION_EPSILON_SQ) return true;
    const dot = Math.abs(
        previous.rotation.x * rotation.x
        + previous.rotation.y * rotation.y
        + previous.rotation.z * rotation.z
        + previous.rotation.w * rotation.w
    );
    return dot < ROTATION_DOT_THRESHOLD;
}

function snowballChanged(previous: SnowballSyncPayload | null, next: SnowballSyncPayload) {
    if (!previous || previous.snowballId !== next.snowballId) return true;
    if (Math.abs(previous.radius - next.radius) > RADIUS_EPSILON) return true;
    if (previous.totalScore !== next.totalScore) return true;
    if (previous.isDashing !== next.isDashing) return true;
    if (previous.isAirborne !== next.isAirborne) return true;
    if (previous.isInvulnerable !== next.isInvulnerable) return true;
    if (Math.abs((previous.velocity ?? 0) - (next.velocity ?? 0)) > VELOCITY_EPSILON) return true;
    if (!previous.position || !next.position || !previous.rotation || !next.rotation) return true;
    const dx = previous.position.x - next.position.x;
    const dy = previous.position.y - next.position.y;
    const dz = previous.position.z - next.position.z;
    if (dx * dx + dy * dy + dz * dz > POSITION_EPSILON_SQ) return true;
    const dot = Math.abs(
        previous.rotation.x * next.rotation.x
        + previous.rotation.y * next.rotation.y
        + previous.rotation.z * next.rotation.z
        + previous.rotation.w * next.rotation.w
    );
    return dot < ROTATION_DOT_THRESHOLD;
}

/**
 * 네트워크 동기화를 담당하는 Lifecycle 컴포넌트
 *
 * delta를 누적해 NETWORK_UPDATE_INTERVAL마다 정확히 한 번 전송한다.
 * - 프레임율에 관계없이 게임 루프 기준으로 일정한 간격을 보장
 * - 잉여 delta(%)를 이월해 누적 오차를 제거
 * - flushWorldState: 호스트가 버퍼에 쌓인 클라이언트 transform을 worldState로 일괄 브로드캐스트
 */
export default function NetworkTick({ active = true }: { active?: boolean }) {
    const world = useWorld();
    const syncTransform    = useNetworkStore(state => state.syncTransform);
    const syncSnowball     = useNetworkStore(state => state.syncSnowball);
    const playerId         = useNetworkStore(state => state.playerId);

    const tickAccRef = useRef(0); // 누적 delta (ms)
    const lastTransformRef = useRef<NetworkTransform | null>(null);
    const lastSnowballRef = useRef<SnowballSyncPayload | null>(null);
    const lastTransformSentAtRef = useRef(-Infinity);
    const lastSnowballSentAtRef = useRef(-Infinity);
    const knockbackRunRef = useRef<{ ackId: string; elapsed: number } | null>(null);

    useFrame((state, delta) => {
        if (!active) return;
        const recovery = useNetworkStore.getState().pendingLocalRecovery;
        if (recovery) {
            let applied = false;
            world.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
                recoverCharacter(character, recovery.transform, recovery.preserveHeading);
                applied = true;
            });
            if (!applied) return;
            world.query(SnowballRef).updateEach(([snowball]) => recoverSnowball(snowball, recovery.snowball));
            lastTransformRef.current = null; lastSnowballRef.current = null;
            useNetworkStore.setState({ pendingLocalRecovery: null });
            resetBasicCameraState();
            // Let the physics/snowball systems settle at the corrected position before publishing it.
            return;
        }
        const knockback = useNetworkStore.getState().pendingKnockback;
        if (knockback) {
            if (knockbackRunRef.current?.ackId !== knockback.ackId) {
                world.query(IsPlayer, CharacterRef).updateEach(() => {
                    knockbackRunRef.current = { ackId: knockback.ackId, elapsed: 0 };
                });
                return;
            }
            let reached = false;
            knockbackRunRef.current.elapsed += Math.min(delta, 1 / 20);
            world.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
                const position = character.position;
                _vec3.set(
                    position.x - knockback.position.x,
                    position.y - knockback.position.y,
                    position.z - knockback.position.z,
                ).projectOnPlane(character.up);
                reached = _vec3.lengthSq() < 0.25 * 0.25;
            });
            if (reached || knockbackRunRef.current.elapsed > 0.6) {
                useNetworkStore.setState({ pendingKnockback: null, lastKnockbackAckId: knockback.ackId });
                knockbackRunRef.current = null;
                lastTransformRef.current = null;
                lastSnowballRef.current = null;
            }
        } else {
            knockbackRunRef.current = null;
        }
        tickAccRef.current += delta * 1000;
        if (tickAccRef.current < NETWORK_UPDATE_INTERVAL) return;
        tickAccRef.current %= NETWORK_UPDATE_INTERVAL; // 잉여분 이월 — 오차 누적 방지
        if (usePlayerDeathStore.getState().status === 'dead') return;
        // A respawn is still placing the player: the old body is not where the player will be.
        if (['resolving', 'failed'].includes(useLoadingStore.getState().playerSpawnStatus)) return;

        if (syncTransform && !knockback) {
            world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
                const pos = ctrl.position;
                _vec3.set(pos.x, pos.y, pos.z);

                const rot = ctrl.rigidBody.rotation();
                _quat.set(rot.x, rot.y, rot.z, rot.w);

                const now = state.clock.elapsedTime * 1000;
                const position = { x: _vec3.x, y: _vec3.y, z: _vec3.z };
                const rotation = { x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w };
                if (
                    now - lastTransformSentAtRef.current >= NETWORK_HEARTBEAT_MS
                    || transformChanged(lastTransformRef.current, position, rotation, ctrl.isProne)
                ) {
                    syncTransform(position, rotation, ctrl.isProne);
                    lastTransformRef.current = { position, rotation, isProne: ctrl.isProne };
                    lastTransformSentAtRef.current = now;
                }
            });
        }

        if (syncSnowball && playerId) {
            world.query(SnowballRef).updateEach(([snowball]) => {
                // 피격 대미지 계산에 쓰이는 정확한 값 — 상대 클라이언트가 위치 변화로 속도를
                // 역산하거나 속도 임계치로 대쉬 여부를 추정하지 않아도 되도록 직접 실어 보낸다.
                const payload: SnowballSyncPayload = {
                    snowballId:  snowball.id,
                    ownerPeerId: playerId,
                    radius:      snowball.radius,
                    totalScore: snowball.score,
                    velocity: Math.abs(snowball.currentVelocity),
                    isAirborne: snowball.isAirborne,
                    isDashing: usePlayerStatsStore.getState().isDashing,
                    isInvulnerable: useSnowballStore.getState().invulnerableUntil > Date.now(),
                    position: {
                        x: snowball.targetPosition.x,
                        y: snowball.targetPosition.y,
                        z: snowball.targetPosition.z,
                    },
                    rotation: {
                        x: snowball.targetRotation.x,
                        y: snowball.targetRotation.y,
                        z: snowball.targetRotation.z,
                        w: snowball.targetRotation.w,
                    },
                };
                const now = state.clock.elapsedTime * 1000;
                if (
                    now - lastSnowballSentAtRef.current >= SNOWBALL_HEARTBEAT_MS
                    || snowballChanged(lastSnowballRef.current, payload)
                ) {
                    syncSnowball(payload);
                    lastSnowballRef.current = payload;
                    lastSnowballSentAtRef.current = now;
                }
            });
        }

    });

    return null;
}
