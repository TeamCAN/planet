import PlayerRenderer from "@/features/player/PlayerRenderer";
import SphereRenderer from "@/global/components/canvas/models/SphereRenderer";
import { BallCollider, RigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/global/constants";
import { Environment, useHelper } from "@react-three/drei";
import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useWorld } from "koota/react";
import * as THREE from "three"
import SnowballRenderer from "@/features/snowball/SnowballRenderer";
import { SnowballRef } from "@/core/traits/SnowballRef";
import { snowballSettings } from "@/features/snowball/constants";
import { calcRemoteHitDamage } from "@/features/snowball/utils/calcRemoteHitDamage";
import { usePlayerStatsStore } from "@/features/player/stores/usePlayerStatsStore";
import { COLLISION_GROUPS } from "@/global/constants";
import { LocalTestItemSpawner } from "@/features/items/components/ItemSpawner";
import PhysicsTick from "@/global/lifecycles/PhysicsTick";
import {PhysicsWrapper} from "@/global/components/PhysicsWrapper";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import { useRemoteSnowballStore } from "@/features/snowball/stores/useRemoteSnowballStore";
import SnowGameplayTick from "@/features/snowball/lifecycles/SnowGameplayTick";
import { remoteNetworkSnowballs, remoteNetworkTransforms } from "@/features/player/remotePlayerRegistry";
import {
    calculateSnowballRadius,
    calculateSnowballScoreValue,
    INITIAL_SNOWBALL_SCORE,
} from "@/features/snowball/score";

// 실제 P2P 연결 없이 리모트 플레이어/눈덩이 충돌을 실험하기 위한 더미
const DUMMY_PEER_ID = "dummy-remote-player";
const DUMMY_SPAWN_POSITION = { x: 0, y: planetSettings.radius + 1.1, z: -15 };
const DUMMY_ROTATION = { x: 0, y: 0, z: 0, w: 1 };
const DUMMY_SNOWBALL_RADIUS = 2.0;
// 눈덩이는 몸통 기준 X축으로 오프셋 — position을 안 주면 RemoteSnowballRenderer가 레거시
// 오프셋+raycast 재구성 경로를 타는데, 그 경로가 RemotePlayerRenderer의 surface-rotation
// 계산과 forward 컨벤션이 어긋나 몸통 반대쪽에 눈덩이가 생겨 도달이 불가능했다.
// 실제 클라이언트처럼 position을 직접 주면 이 문제를 우회하면서, 몸통 옆에 둬서
// 몸통 충돌에 막히지 않고 바로 걸어가 부딪힐 수 있게 한다.
const DUMMY_SNOWBALL_OFFSET = new THREE.Vector3(3, 0, 0);

const _myPos = new THREE.Vector3();
const _dummySnowballPos = new THREE.Vector3();
const _knockbackDir = new THREE.Vector3();

function DummyRemotePlayer() {
    const kootaWorld = useWorld();
    const dummyScoreRef = useRef(calculateSnowballScoreValue(DUMMY_SNOWBALL_RADIUS));
    const wasOverlappingRef = useRef(false);
    // 실제 판정에 쓰는 권위 있는 위치. 렌더러는 dev의 공유 네트워크 레지스트리 값을 보간한다.
    const dummyPosRef = useRef(new THREE.Vector3(DUMMY_SPAWN_POSITION.x, DUMMY_SPAWN_POSITION.y, DUMMY_SPAWN_POSITION.z));

    useEffect(() => {
        dummyScoreRef.current = calculateSnowballScoreValue(DUMMY_SNOWBALL_RADIUS);
        dummyPosRef.current.set(DUMMY_SPAWN_POSITION.x, DUMMY_SPAWN_POSITION.y, DUMMY_SPAWN_POSITION.z);
        _dummySnowballPos.copy(dummyPosRef.current).add(DUMMY_SNOWBALL_OFFSET);
        const snowball = {
            snowballId: "dummy-snowball",
            ownerPeerId: DUMMY_PEER_ID,
            radius: calculateSnowballRadius(dummyScoreRef.current),
            totalScore: dummyScoreRef.current,
            position: { x: _dummySnowballPos.x, y: _dummySnowballPos.y, z: _dummySnowballPos.z },
        };
        remoteNetworkTransforms.set(DUMMY_PEER_ID, {
            position: DUMMY_SPAWN_POSITION,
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

    // 더미는 진짜 클라이언트가 없어서 "맞으면 스스로 대미지 + 넉백을 적용하는"
    // processDefensiveHit.ts를 실행할 주체가 없다. 실제 원격 플레이어라면 자기 자신에게
    // 적용했을 것과 동일한 공식으로 더미 쪽에서 대신 시뮬레이션한다.
    //
    // 판정 기준은 자체적인 거리 계산이 아니라 snowball.isCollidingRemotePlayer를 그대로 쓴다 —
    // 이건 updateSnowballSystem.ts가 "실제 Rapier 콜라이더끼리 겹쳤는지"로 계산해서 내 캐릭터의
    // 넉백(-2.0)에도 똑같이 쓰이는 값이다. 따로 거리 공식을 만들면 더미가 반응하는 시점과
    // 내 캐릭터가 실제로 넉백되는 시점이 어긋나서(더미가 실제 접촉 전에 먼저 도망가버려서
    // 내 쪽은 끝내 안 닿은 걸로 처리되는) 더미만 밀려나고 나는 안 밀려나는 문제가 생긴다.
    useFrame(() => {
        let myRadius = 0;
        let hasMyBall = false;
        let isTouchingDummy = false;
        kootaWorld.query(SnowballRef).updateEach(([snowball]) => {
            myRadius = snowball.radius;
            _myPos.copy(snowball.targetPosition);
            hasMyBall = true;
            isTouchingDummy = snowball.isCollidingRemotePlayer;
        });
        if (!hasMyBall || myRadius <= 0) return;

        const dummyBodyPos = dummyPosRef.current;
        _dummySnowballPos.copy(dummyBodyPos).add(DUMMY_SNOWBALL_OFFSET);

        if (!isTouchingDummy) {
            wasOverlappingRef.current = false;
            return;
        }
        if (wasOverlappingRef.current) return;
        wasOverlappingRef.current = true;

        // 실제 플레이어 피격과 동일하게 더미 자신의 현재 점수를 기준으로 계산
        const { isDashing } = usePlayerStatsStore.getState();
        const damage = calcRemoteHitDamage(dummyScoreRef.current);
        if (damage <= 0) return;

        dummyScoreRef.current = Math.max(INITIAL_SNOWBALL_SCORE, dummyScoreRef.current - damage);
        const newRadius = calculateSnowballRadius(dummyScoreRef.current);

        // 피격 지점(내 눈덩이) 반대 방향으로 밀려남 — 몸/눈덩이 둘 다 그 힘만큼 같이 이동
        _knockbackDir.copy(dummyBodyPos).sub(_myPos);
        _knockbackDir.y = 0; // 더미는 회전 없이 수평으로만 밀려나게 단순화
        if (_knockbackDir.lengthSq() < 0.000001) _knockbackDir.set(1, 0, 0);
        _knockbackDir.normalize();

        // processDefensiveHit.ts와 동일하게 대쉬 공격이면 넉백을 더 강하게
        const knockbackDistance = isDashing
            ? snowballSettings.remoteHitKnockbackDistance * snowballSettings.dashKnockbackMultiplier
            : snowballSettings.remoteHitKnockbackDistance;
        dummyPosRef.current.addScaledVector(_knockbackDir, knockbackDistance);
        const newDummyPos = {
            x: dummyPosRef.current.x,
            y: dummyPosRef.current.y,
            z: dummyPosRef.current.z,
        };
        remoteNetworkTransforms.set(DUMMY_PEER_ID, {
            position: newDummyPos,
            rotation: DUMMY_ROTATION,
        });

        _dummySnowballPos.copy(dummyPosRef.current).add(DUMMY_SNOWBALL_OFFSET);
        const snowball = {
            snowballId: "dummy-snowball",
            ownerPeerId: DUMMY_PEER_ID,
            radius: newRadius,
            totalScore: dummyScoreRef.current,
            position: { x: _dummySnowballPos.x, y: _dummySnowballPos.y, z: _dummySnowballPos.z },
            rotation: DUMMY_ROTATION,
        };
        remoteNetworkSnowballs.set(DUMMY_PEER_ID, snowball);
        useRemoteSnowballStore.getState().updateSnowball(snowball);
    });

    return (
        <RemotePlayerRenderer
            peerId={DUMMY_PEER_ID}
            initialTransform={{ position: DUMMY_SPAWN_POSITION, rotation: DUMMY_ROTATION }}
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
            {/* SnowyPlanetWorldRenderer가 아닌 bare SphereRenderer를 쓰는 테스트 씬이라
                scene.environment(IBL)를 세팅해주는 곳이 없어서 회색/흰색 표면이 검게 나온다.
                SnowyPlanetWorldRenderer.tsx와 동일한 skybox를 직접 세팅해 보정 */}
            <Environment
                files={[
                    '/assets/textures/skybox/px.png',
                    '/assets/textures/skybox/nx.png',
                    '/assets/textures/skybox/py.png',
                    '/assets/textures/skybox/ny.png',
                    '/assets/textures/skybox/pz.png',
                    '/assets/textures/skybox/nz.png',
                ]}
            />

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
