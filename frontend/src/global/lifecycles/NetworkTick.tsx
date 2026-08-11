// planet/src/global/lifecycles/NetworkTick.tsx
import { useRef } from 'react';
import { useWorld } from "koota/react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { SnowballRef } from "@/core/traits/SnowballRef";
import { useNetworkStore } from "@/features/network/usePeerNetwork";
import { usePlayerDeathStore } from "@/features/player/death";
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
    const flushWorldState  = useNetworkStore(state => state.flushWorldState);
    const myPeerId         = useNetworkStore(state => state.peerId);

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

        // ── 눈덩이 상태 동기화 (radius만 전송 — 위치는 원격에서 플레이어 위치 기반으로 로컬 계산) ──
        if (syncSnowball && myPeerId) {
            world.query(SnowballRef).updateEach(([snowball]) => {
                const bonusScore = useSnowballStore.getState().bonusScore;
                syncSnowball({
                    snowballId:  snowball.id,
                    ownerPeerId: myPeerId,
                    radius:      snowball.radius,
                    bonusScore,
                    totalScore: calculateSnowballScore(snowball.radius, bonusScore),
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

        // ── 호스트 worldState 브로드캐스트 (host 역할일 때만 실행) ────────
        flushWorldState?.();
    });

    return null;
}
