// planet/src/core/systems/syncNetworkTransform.ts
import type { World } from "koota";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";

// 재사용을 위한 THREE 객체들 (성능 최적화)
const _vec3 = new THREE.Vector3();
const _quat = new THREE.Quaternion();

/**
 * 로컬 플레이어의 위치와 회전을 네트워크로 동기화하는 시스템
 * @param world Koota world 인스턴스
 * @param sendTransform 네트워크 전송 함수 (usePeerNetwork에서 제공)
 */
export const syncNetworkTransform = (
    world: World,
    sendTransform: (
        position: { x: number; y: number; z: number },
        quaternion: { x: number; y: number; z: number; w: number }
    ) => void
) => {
    // query().updateEach() 체이닝 패턴 사용
    world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
        // 현재 플레이어의 위치 (Rapier Vector를 THREE.Vector3로 변환)
        const pos = ctrl.position;
        _vec3.set(pos.x, pos.y, pos.z);

        // 현재 플레이어의 회전 (Quaternion)
        const rot = ctrl.rigidBody.rotation();
        _quat.set(rot.x, rot.y, rot.z, rot.w);

        // 네트워크로 전송 (내부적으로 throttling 적용됨)
        sendTransform(_vec3, _quat);
    });
};
