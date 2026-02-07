// planet/src/global/lifecycles/NetworkTick.tsx
import { useWorld } from "koota/react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { useNetworkStore } from "@/features/network/usePeerNetwork";

// 재사용을 위한 THREE 객체들 (성능 최적화)
const _vec3 = new THREE.Vector3();
const _quat = new THREE.Quaternion();

/**
 * 네트워크 동기화를 담당하는 Lifecycle 컴포넌트
 * - 매 프레임마다 로컬 플레이어의 Transform을 네트워크로 전송
 */
export default function NetworkTick() {
    const world = useWorld();
    const sendTransform = useNetworkStore(state => state.sendTransform);

    useFrame(() => {
        if (sendTransform) {
            world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
                const pos = ctrl.position;
                _vec3.set(pos.x, pos.y, pos.z);

                const rot = ctrl.rigidBody.rotation();
                _quat.set(rot.x, rot.y, rot.z, rot.w);

                sendTransform(_vec3, _quat);
            });
        }
    });

    return null;
}
