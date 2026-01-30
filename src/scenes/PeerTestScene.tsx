import PlayerRenderer from "@/features/player/PlayerRenderer";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import CameraRenderer from "@/features/camera/CameraRenderer";
import SphereRenderer from "@/global/components/SphereRenderer";
import { Physics } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/global/constants";
import { useHelper } from "@react-three/drei";
import { useRef, useEffect } from "react";
import * as THREE from "three";
import { createRoot } from "react-dom/client";
import { useFrame } from "@react-three/fiber";
import { useQuery } from "koota/react";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { usePlayerStore } from "@/features/player/stores/usePlayerStore";
import { usePeerNetwork } from "@/features/network/usePeerNetwork";
import { NetworkUI } from "@/features/network/NetworkUI";

/**
 * NetworkSync 컴포넌트
 * 로컬 플레이어의 위치와 회전을 네트워크로 전송하는 역할
 * useFrame을 사용하여 매 프레임마다 실행되지만, sendTransform 내부에서 throttling 처리됨
 */
function NetworkSync({ sendTransform }: {
    sendTransform: (position: { x: number; y: number; z: number }, quaternion: { x: number; y: number; z: number; w: number }) => void;
}) {
    // Koota ECS에서 로컬 플레이어 엔티티 쿼리
    const players = useQuery(IsPlayer, CharacterRef);

    useFrame(() => {
        // 로컬 플레이어가 존재하는 경우 (보통 1개)
        if (players.length > 0) {
            const playerEntity = players[0];
            const character = playerEntity.get(CharacterRef);

            if (character) {
                // 현재 플레이어의 위치 (Rapier Vector를 THREE.Vector3로 변환)
                const pos = character.position;
                const vec3 = new THREE.Vector3(pos.x, pos.y, pos.z);

                // 현재 플레이어의 회전 (Quaternion)
                // character.rigidBody.rotation()은 {x, y, z, w} 객체 반환
                const rot = character.rigidBody.rotation();
                const quat = new THREE.Quaternion(rot.x, rot.y, rot.z, rot.w);

                // 네트워크로 전송 (usePeerNetwork의 throttling 적용됨)
                sendTransform(vec3, quat);
            }
        }
    });

    return null; // 렌더링 없음 (로직만 수행)
}

/**
 * PeerTestScene - PeerJS를 이용한 멀티플레이어 테스트 씬
 * 여러 플레이어가 동시에 접속하여 위치를 동기화할 수 있음
 */
export default function PeerTestScene() {
    const lightRef = useRef(null!);
    useHelper(lightRef, THREE.DirectionalLightHelper, 1);

    // === PeerJS 네트워크 훅 호출 ===
    const networkState = usePeerNetwork();

    // === Zustand 스토어에서 원격 플레이어 목록 가져오기 ===
    const remotePlayers = usePlayerStore(state => state.remotePlayers);

    // === NetworkUI를 DOM에 마운트 ===
    useEffect(() => {
        // UI 컨테이너 생성
        const uiContainer = document.createElement('div');
        uiContainer.id = 'network-ui-container';
        document.body.appendChild(uiContainer);

        // React 18의 createRoot 사용
        const root = createRoot(uiContainer);
        root.render(<NetworkUI {...networkState} />);

        // 클린업: 컴포넌트 언마운트 시 제거
        return () => {
            root.unmount();
            document.body.removeChild(uiContainer);
        };
    }, [networkState.peerId, networkState.connectionState, networkState.connectedPeers]);

    return <>
        {/* === 물리 시뮬레이션 === */}
        <Physics
            gravity={[0, 0, 0]} // 중력 비활성화 (SphericalGravitySystem 사용)
            interpolate={true}  // 물리 보간 활성화
        >
            {/* 구형 중력 시스템 */}
            <SphericalGravitySystem gravityStrength={9.81} />

            {/* 월드 틱: ECS 시스템 업데이트 */}
            <WorldTick />

            {/* 카메라 렌더러 */}
            <CameraRenderer />

            {/* === 로컬 플레이어 (주황색) === */}
            <PlayerRenderer position={[0, planetSettings.radius + 10, 0]} />

            {/* === 원격 플레이어들 (청록색) === */}
            {/* Zustand 스토어에서 가져온 모든 원격 플레이어를 렌더링 */}
            {Object.entries(remotePlayers).map(([peerId, transform]) => (
                <RemotePlayerRenderer
                    key={peerId}
                    position={transform.position}
                    rotation={transform.rotation}
                />
            ))}

            {/* === 네트워크 동기화 로직 === */}
            <NetworkSync sendTransform={networkState.sendTransform} />

            {/* === 행성 렌더링 === */}
            <SphereRenderer radius={planetSettings.radius} />

            {/* === 조명 === */}
            <ambientLight color={"white"} intensity={3} />
        </Physics>
    </>
}
