import PlayerRenderer from "@/features/player/PlayerRenderer";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import BasicCameraRenderer from "@/features/camera/BasicCameraRenderer";
import SphereRenderer from "@/global/components/canvas/models/SphereRenderer";
import { Physics } from "@react-three/rapier";
import WorldTick from "@/global/lifecycles/WorldTick";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/global/constants";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";

/**
 * NameTagTestScene — 이름표 시스템 전용 테스트 씬
 * 외부 디버그 오버레이(NameTagDebugOverlay)와 함께 사용.
 */
export default function NameTagTestScene() {
    const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);

    return (
        <Physics gravity={[0, 0, 0]} interpolate={true}>
            <SphericalGravitySystem gravityStrength={9.81} />
            <WorldTick />
            <NetworkTick />
            <BasicCameraRenderer />

            {/* 로컬 플레이어 (주황색, 이름표 포함) */}
            <PlayerRenderer position={[0, planetSettings.radius + 10, 0]} />

            {/* 원격 플레이어 (청록색, 이름표 포함) */}
            {Object.entries(remotePlayers).map(([peerId, transform]) => (
                <RemotePlayerRenderer
                    key={peerId}
                    peerId={peerId}
                    position={transform.position}
                    rotation={transform.rotation}
                />
            ))}

            <SphereRenderer radius={planetSettings.radius} />
            <directionalLight position={[50, 100, 50]} intensity={2} castShadow />
            <ambientLight color="white" intensity={3} />
        </Physics>
    );
}
