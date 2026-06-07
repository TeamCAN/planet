// planet/src/scenes/PeerTestScene.tsx
import PlayerRenderer from "@/features/player/PlayerRenderer";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import BasicCameraRenderer from "@/features/camera/BasicCameraRenderer";
import SphereRenderer from "@/global/components/canvas/models/SphereRenderer";
import { Physics } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import NetworkTick from "@/global/lifecycles/NetworkTick"; // 추가
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/global/constants";
import { useHelper } from "@react-three/drei";
import { useRef } from "react";
import * as THREE from "three";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import PhysicsTick from "@/global/lifecycles/PhysicsTick";

/**
 * PeerTestScene - PeerJS를 이용한 멀티플레이어 테스트 씬
 * 순수하게 씬 렌더링만 담당 (네트워크 로직은 분리됨)
 */
export default function PeerTestScene() {
    const lightRef = useRef(null!);
    useHelper(lightRef, THREE.DirectionalLightHelper, 1);

    // Zustand 스토어에서 원격 플레이어 목록 가져오기
    const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);

    return <>
        <Physics
            gravity={[0, 0, 0]}
            interpolate={true}
        >
            {/* 구형 중력 시스템 */}
            <SphericalGravitySystem gravityStrength={9.81} />

            {/* 월드 틱: ECS 시스템 업데이트 */}
            <WorldTick />

            {/* 네트워크 틱: 네트워크 동기화 */}
            <NetworkTick />

            <PhysicsTick />

            {/* 카메라 렌더러 */}
            <BasicCameraRenderer />

            {/* 카메라 렌더러 */}
            <BasicCameraRenderer />

            {/* 로컬 플레이어 (주황색) */}
            <PlayerRenderer position={[0, planetSettings.radius + 10, 0]} />

            {/* 원격 플레이어들 (청록색) */}
            {Object.entries(remotePlayers).map(([peerId, transform]) => (
                <RemotePlayerRenderer
                    key={peerId}
                    position={transform.position}
                    rotation={transform.rotation}
                />
            ))}

            {/* 행성 렌더링 */}
            <SphereRenderer radius={planetSettings.radius} />

            {/* 조명 */}
            <ambientLight color={"white"} intensity={3} />
        </Physics>
    </>
}
