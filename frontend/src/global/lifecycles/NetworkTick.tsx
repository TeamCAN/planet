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
import { calculateSnowballScore } from "@/features/snowball/score";
// 재사용을 위한 THREE 객체들 (성능 최적화)
const _vec3 = new THREE.Vector3();
const _quat = new THREE.Quaternion();

/**
 * 네트워크 동기화를 담당하는 Lifecycle 컴포넌트
 *
 * delta를 누적해 NETWORK_UPDATE_INTERVAL마다 정확히 한 번 전송한다.
 * - 프레임율에 관계없이 게임 루프 기준으로 일정한 간격을 보장
 * - 잉여 delta(%)를 이월해 누적 오차를 제거
 * - flushWorldState: 호스트가 버퍼에 쌓인 클라이언트 transform을 worldState로 일괄 브로드캐스트
 */
export default function NetworkTick() {
    const world = useWorld();
    const syncTransform    = useNetworkStore(state => state.syncTransform);
    const syncSnowball     = useNetworkStore(state => state.syncSnowball);
    const playerId         = useNetworkStore(state => state.playerId);

    const tickAccRef = useRef(0); // 누적 delta (ms)

    useFrame((_, delta) => {
        tickAccRef.current += delta * 1000;
        if (tickAccRef.current < 1000 / 30) return;
        tickAccRef.current %= 1000 / 30; // 잉여분 이월 — 오차 누적 방지
        if (usePlayerDeathStore.getState().status === 'dead') return;

        // ── 플레이어 Transform 동기화 ──────────────────────────────────────
        if (syncTransform) {
            world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
                const pos = ctrl.position;
                _vec3.set(pos.x, pos.y, pos.z);

                const rot = ctrl.rigidBody.rotation();
                _quat.set(rot.x, rot.y, rot.z, rot.w);

                syncTransform(_vec3, _quat);
            });
        }

        // ── 눈덩이 상태 동기화 (radius + transform 전송) ──
        if (syncSnowball && playerId) {
            world.query(SnowballRef).updateEach(([snowball]) => {
                const bonusScore = useSnowballStore.getState().bonusScore;
                // 피격 대미지 계산에 쓰이는 정확한 값 — 상대 클라이언트가 위치 변화로 속도를
                // 역산하거나 속도 임계치로 대쉬 여부를 추정하지 않아도 되도록 직접 실어 보낸다.
                syncSnowball({
                    snowballId:  snowball.id,
                    ownerPeerId: playerId,
                    radius:      snowball.radius,
                    bonusScore,
                    totalScore: calculateSnowballScore(snowball.radius, bonusScore),
                    velocity: Math.abs(snowball.currentVelocity),
                    isDashing: usePlayerStatsStore.getState().isDashing,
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
                });
            });
        }

    });

    return null;
}
