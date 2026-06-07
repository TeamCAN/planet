import { useRef } from "react";
import * as THREE from "three";
import { useHelper, Html } from "@react-three/drei";
import { Physics, RigidBody } from '@react-three/rapier';
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { NetworkManager } from "@/features/network/NetworkManager";
import { planetSettings } from "@/global/constants";

import PlayerRenderer from "@/features/player/PlayerRenderer";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import SnowballRenderer from "@/features/snowball/SnowballRenderer";
import RemoteSnowballRenderer from "@/features/snowball/RemoteSnowballRenderer";
import SphereRenderer from "@/global/components/canvas/models/SphereRenderer";
import WorldTick from "@/global/lifecycles/WorldTick";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import PhysicsTick from "@/global/lifecycles/PhysicsTick";

export default function SnowPeerSyncTestScene() {
    const lightRef = useRef(null!);
    useHelper(lightRef, THREE.DirectionalLightHelper, 1);

    const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);

    return (
        <>
            <Html>
                <NetworkManager />
            </Html>

            <Physics
                gravity={[0, 0, 0]}
                interpolate={true}
                debug={false}
            >
                <SphericalGravitySystem gravityStrength={9.81} />
                <WorldTick />
                <PhysicsTick />
                <NetworkTick />

                {/* 로컬 플레이어 & 눈덩이 */}
                <PlayerRenderer position={[0, planetSettings.radius + 1.1, 0]}>
                    <SnowballRenderer />
                </PlayerRenderer>

                {/* 원격 플레이어들 & 눈덩이 */}
                {Object.entries(remotePlayers).map(([peerId, transform]) => (
                    <RemotePlayerRenderer
                        key={peerId}
                        peerId={peerId}
                        position={transform.position}
                        rotation={transform.rotation}
                    />
                ))}
                {Object.keys(remotePlayers).map((peerId) => (
                    <RemoteSnowballRenderer key={`snowball-${peerId}`} peerId={peerId} />
                ))}

                {/* 행성 */}
                <SphereRenderer radius={planetSettings.radius} />

                <RigidBody type="dynamic" position={[10, planetSettings.radius + 10, 0]}>
                    <mesh receiveShadow castShadow>
                        <boxGeometry args={[2, 2, 2]} />
                        <meshStandardMaterial color={"#888"} />
                    </mesh>
                </RigidBody>

                <directionalLight ref={lightRef} position={[50, 100, 50]} intensity={2} castShadow />
                <ambientLight color={"white"} intensity={3} />
            </Physics>
        </>
    );
}
