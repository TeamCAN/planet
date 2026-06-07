// planet/src/global/lifecycles/NetworkTick.tsx
import { useWorld } from "koota/react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { SnowballRef } from "@/core/traits/SnowballRef";
import { useNetworkStore } from "@/features/network/usePeerNetwork";

// 재사용을 위한 THREE 객체들 (성능 최적화)
const _vec3 = new THREE.Vector3();
const _quat = new THREE.Quaternion();

/**
 * 네트워크 동기화를 담당하는 Lifecycle 컴포넌트
 * - 매 프레임마다 로컬 플레이어의 Transform을 네트워크로 전송
 * - 매 프레임마다 눈덩이의 위치/반지름을 네트워크로 전송
 * (각각 20Hz로 throttle됨 — usePlayerNetworkActions 참고)
 */
export default function NetworkTick() {
    const world = useWorld();
    const syncTransform = useNetworkStore(state => state.syncTransform);
    const syncSnowball  = useNetworkStore(state => state.syncSnowball);
    const myPeerId      = useNetworkStore(state => state.myPeerId);

    useFrame(() => {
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

        // ── 눈덩이 상태 동기화 ────────────────────────────────────────────
        if (syncSnowball && myPeerId) {
            world.query(SnowballRef).updateEach(([snowball]) => {
                const pos = snowball.position;
                syncSnowball({
                    snowballId:  snowball.snowballId,
                    ownerPeerId: myPeerId,
                    position:    { x: pos.x, y: pos.y, z: pos.z },
                    radius:      snowball.radius,
                });
            });
        }
    });

    return null;
}
