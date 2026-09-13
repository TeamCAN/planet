import PlayerRenderer from "@/features/player/PlayerRenderer";
import SphereRenderer from "@/global/components/canvas/models/SphereRenderer";
import { BallCollider, RigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/global/constants";
import { useHelper } from "@react-three/drei";
import { useEffect, useRef } from "react";
import * as THREE from "three"
import SnowballRenderer from "@/features/snowball/SnowballRenderer";
import { COLLISION_GROUPS } from "@/global/constants";
import { LocalTestItemSpawner } from "@/features/items/components/ItemSpawner";
import PhysicsTick from "@/global/lifecycles/PhysicsTick";
import {PhysicsWrapper} from "@/global/components/PhysicsWrapper";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import { useRemoteSnowballStore } from "@/features/snowball/stores/useRemoteSnowballStore";
import SnowGameplayTick from "@/features/snowball/lifecycles/SnowGameplayTick";
import { remoteNetworkSnowballs, remoteNetworkTransforms } from "@/features/player/remotePlayerRegistry";

// 실제 P2P 연결 없이 리모트 플레이어/눈덩이 충돌을 실험하기 위한 더미
const DUMMY_PEER_ID = "dummy-remote-player";
const DUMMY_POSITION = { x: 0, y: planetSettings.radius + 1.1, z: -15 };
const DUMMY_ROTATION = { x: 0, y: 0, z: 0, w: 1 };
const DUMMY_SNOWBALL_RADIUS = 2.0;

function DummyRemotePlayer() {
    useEffect(() => {
        const snowball = {
            snowballId: "dummy-snowball",
            ownerPeerId: DUMMY_PEER_ID,
            radius: DUMMY_SNOWBALL_RADIUS,
        };
        remoteNetworkTransforms.set(DUMMY_PEER_ID, {
            position: DUMMY_POSITION,
            rotation: DUMMY_ROTATION,
        });
        remoteNetworkSnowballs.set(DUMMY_PEER_ID, snowball);
        useRemoteSnowballStore.getState().updateSnowball(snowball);

        return () => {
            useRemoteSnowballStore.getState().removeSnowball(DUMMY_PEER_ID);
            remoteNetworkTransforms.delete(DUMMY_PEER_ID);
            remoteNetworkSnowballs.delete(DUMMY_PEER_ID);
        };
    }, []);

    return (
        <RemotePlayerRenderer
            peerId={DUMMY_PEER_ID}
            initialTransform={{ position: DUMMY_POSITION, rotation: DUMMY_ROTATION }}
        />
    );
}

// Test scene for snowball throwing/collision against fixed obstacle spheres on the planet.
export default function SnowTestScene() {
    const lightRef = useRef(null!);
    useHelper(lightRef, THREE.DirectionalLightHelper, 1);
    return <>
        <PhysicsWrapper>
            <SphericalGravitySystem gravityStrength={9.81} />
            <WorldTick />
            <PhysicsTick />
            <SnowGameplayTick />
            <PlayerRenderer position={[0, planetSettings.radius + 1.1, 0]}>
                <SnowballRenderer />
            </PlayerRenderer>
            <SphereRenderer radius={planetSettings.radius} />
            <LocalTestItemSpawner />
            {/* 리모트 플레이어/눈덩이 충돌 실험용 더미 (플레이어 정면 -Z 방향 15유닛) */}
            <DummyRemotePlayer />
            {/* 테스터용 거대 눈덩이 장애물 (파란색) */}
            <RigidBody
                type="fixed"
                position={[10, planetSettings.radius + 2, 20]}
                colliders={false}
                collisionGroups={COLLISION_GROUPS.OBSTACLE}
            >
                <BallCollider args={[5]} />
                <mesh receiveShadow castShadow>
                    <sphereGeometry args={[5]} />
                    <meshStandardMaterial
                        color={"#4488ff"}
                        emissive={"#112244"}
                        roughness={0.2}
                        metalness={0.8}
                    />
                </mesh>
            </RigidBody>

            {/* 테스트용 작은 눈덩이 장애물 (초록색) */}
            <RigidBody
                type="fixed"
                position={[-5, planetSettings.radius + 1, -10]}
                colliders={false}
                collisionGroups={COLLISION_GROUPS.OBSTACLE}
            >
                <BallCollider args={[1]} />
                <mesh receiveShadow castShadow>
                    <sphereGeometry args={[1]} />
                    <meshStandardMaterial color={"#44ff88"} />
                </mesh>
            </RigidBody>
        </PhysicsWrapper>
        <ambientLight color={"white"} intensity={3} />
    </>
}
