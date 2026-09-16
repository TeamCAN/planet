import { useRef, useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { BallCollider, RapierRigidBody, RigidBody } from "@react-three/rapier";
import type { Collider } from "@dimforge/rapier3d-compat";
import { COLLISION_GROUPS } from "@/global/constants";
import { useWorld } from "koota/react";
import { SnowballRef, Snowball } from "@/core/traits/SnowballRef";
import { snowballSettings } from "./constants";
import { getSharedNoisySnowballGeometry } from "./utils/createNoisySnowballGeometry";
import { SnowDepthField, useSnowImpactHillStore } from "@/features/planet/snow";
import { planetSettings } from "@/features/planet/constants";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import * as THREE from "three";
import { ThreeRef } from '@/core/traits/ThreeRef';
import { ReceivesPlanetLightBounce } from '@/core/traits/ReceivesPlanetLightBounce';
import { SnowballMaterial } from '@/features/graphic/materials/SnowballMaterial';
import { WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';
import { CollisionPopEmitter } from "@/features/effects/CollisionPopEmitter";
import { usePlayerDeathStore } from "@/features/player/death";

// 굴림 애니메이션 scratch
const _rDelta = new THREE.Vector3();
const _rAxis = new THREE.Vector3();
const _rLocalDir = new THREE.Vector3();
const _rParentInvQuat = new THREE.Quaternion();
const _rDeltaQ = new THREE.Quaternion();

// snow trail scratch
const _snowPrev = new THREE.Vector3();
const MIN_VALID_SNOW_POSITION_SQ = Math.pow(planetSettings.radius * 0.5, 2);
const SNOW_TRAIL_STAMP_INTERVAL = 1 / 15;
const SNOW_TRAIL_MIN_DISTANCE = 0.08;

// Renders the local player's snowball: physics sensor collider, rolling visual mesh
// and trail/growth effects, and registers it as a koota entity for other systems.
export default function SnowballRenderer() {
    const kootaWorld = useWorld();
    const rbRef = useRef<RapierRigidBody>(null!);
    const snowballRef = useRef<Snowball | null>(null);
    const colliderRef = useRef<Collider | null>(null);
    const colliderRadiusRef = useRef(snowballSettings.initialRadius);

    const visualRef = useRef<THREE.Group>(null);
    const meshRef = useRef<THREE.Mesh>(null);
    const lastPosRef = useRef<THREE.Vector3 | null>(null);
    const rollQuat = useRef(new THREE.Quaternion());
    const trailSeqRef = useRef(0);
    const peerId = useNetworkStore((state) => state.playerId);
    const syncSnowTrail = useNetworkStore((state) => state.syncSnowTrail);
    const requestSnowImpactHillCarve = useNetworkStore((state) => state.requestSnowImpactHillCarve);
    const isDead = usePlayerDeathStore((state) => state.status === 'dead');

    // snow carving용 직전 프레임 위치
    const snowLastPosRef = useRef<THREE.Vector3 | null>(null);
    const snowLastStampTimeRef = useRef(0);

    // 충돌 시 "펑" 터지는 눈 파티클
    const collisionPopEmitter = useMemo(() => new CollisionPopEmitter(), []);
    const wasCollidingRef = useRef(false);
    useEffect(() => () => collisionPopEmitter.dispose(), [collisionPopEmitter]);

    // 굴림 애니메이션 (기본 priority — 시스템과 같은 우선순위에서 거리 계산)
    useFrame(() => {
        if (isDead) return;
        const snowball = snowballRef.current;
        if (!snowball || !meshRef.current) return;

        const currentPos = snowball.targetPosition;

        if (!lastPosRef.current) {
            lastPosRef.current = currentPos.clone();
            return;
        }

        _rDelta.subVectors(currentPos, lastPosRef.current);
        const dist = _rDelta.length();
        lastPosRef.current.copy(currentPos);

        if (dist < 0.001) return;

        _rDelta.divideScalar(dist);

        _rParentInvQuat.copy(snowball.targetRotation).conjugate();
        _rLocalDir.copy(_rDelta).applyQuaternion(_rParentInvQuat);

        _rAxis.set(_rLocalDir.z, 0, -_rLocalDir.x);
        const axisLen = _rAxis.length();
        if (axisLen < 0.001) return;

        _rAxis.divideScalar(axisLen);
        _rDeltaQ.setFromAxisAngle(_rAxis, dist / snowball.radius);
        rollQuat.current.premultiply(_rDeltaQ).normalize();
        meshRef.current.quaternion.copy(rollQuat.current);
    });

    // snow trail (RT 갱신 + carve)
    useFrame(({ clock }) => {
        if (isDead) return;
        const snowball = snowballRef.current;
        if (!snowball) return;
        const currentPos = snowball.targetPosition;

        if (currentPos.lengthSq() < MIN_VALID_SNOW_POSITION_SQ) {
            snowLastPosRef.current = null;
            snowLastStampTimeRef.current = clock.elapsedTime;
            return;
        }

        SnowDepthField.update(currentPos);

        if (snowLastPosRef.current) {
            _snowPrev.copy(snowLastPosRef.current);
            const trailDistanceSq = currentPos.distanceToSquared(_snowPrev);
            const maxContinuousDistance = Math.max(25, snowball.radius * 8);
            if (trailDistanceSq > maxContinuousDistance * maxContinuousDistance) {
                snowLastPosRef.current.copy(currentPos);
                snowLastStampTimeRef.current = clock.elapsedTime;
                return;
            }

            const minStampDistance = Math.max(SNOW_TRAIL_MIN_DISTANCE, snowball.radius * 0.2);
            const canStamp = clock.elapsedTime - snowLastStampTimeRef.current
                >= SNOW_TRAIL_STAMP_INTERVAL;
            if (canStamp && trailDistanceSq >= minStampDistance * minStampDistance) {
                if (useSnowImpactHillStore.getState().hills.length > 0) {
                    requestSnowImpactHillCarve?.({
                        from: { x: _snowPrev.x, y: _snowPrev.y, z: _snowPrev.z },
                        to: { x: currentPos.x, y: currentPos.y, z: currentPos.z },
                        snowballRadius: snowball.radius,
                    });
                }

                if (SnowDepthField.hasSnowAt(currentPos)) {
                    SnowDepthField.stampTrail(_snowPrev, currentPos, snowball.radius);
                    syncSnowTrail?.({
                        id: `${peerId || 'local'}:${trailSeqRef.current++}`,
                        from: { x: _snowPrev.x, y: _snowPrev.y, z: _snowPrev.z },
                        to: { x: currentPos.x, y: currentPos.y, z: currentPos.z },
                        radius: snowball.radius,
                        sourcePeerId: peerId,
                    });
                }
                snowLastPosRef.current.copy(currentPos);
                snowLastStampTimeRef.current = clock.elapsedTime;
            }
        } else {
            snowLastPosRef.current = currentPos.clone();
            snowLastStampTimeRef.current = clock.elapsedTime;
        }
    });

    // Fires a one-shot snow burst the instant the snowball starts touching an obstacle/player
    // (isColliding stays true for the whole overlap duration, so we edge-detect false->true here).
    useFrame((_, delta) => {
        if (isDead) return;
        const snowball = snowballRef.current;
        if (!snowball) return;

        const isColliding = snowball.isColliding;
        if (isColliding && !wasCollidingRef.current) {
            collisionPopEmitter.burst(snowball.targetPosition);
        }
        wasCollidingRef.current = isColliding;

        collisionPopEmitter.update(delta);
    });

    // Applies the snowball's simulated position/rotation/scale to the visual group,
    // running at low priority (-100) so it executes after physics/systems have updated
    useFrame(() => {
        if (isDead) return;
        const snowball = snowballRef.current;
        if (!snowball || !visualRef.current || !meshRef.current) return;

        visualRef.current.position.copy(snowball.targetPosition);
        visualRef.current.quaternion.copy(snowball.targetRotation);
        if (meshRef.current.userData.spawnWarmup !== true) {
            meshRef.current.scale.setScalar(snowball.radius);
        }

        // 실제 콜라이더도 반지름 성장에 맞춰 갱신 — 안 하면 콜라이더가 initialRadius로 고정돼서
        // 다른 시스템이 이 콜라이더를 직접 쿼리할 때(예: 상대가 나를 쳤는지 판정) 실제 크기보다
        // 작게 인식된다.
        if (!colliderRef.current && rbRef.current) {
            colliderRef.current = rbRef.current.collider(0) ?? null;
        }
        if (colliderRef.current && Math.abs(colliderRadiusRef.current - snowball.radius) > 0.001) {
            colliderRadiusRef.current = snowball.radius;
            colliderRef.current.setRadius(snowball.radius);
        }
    }, -100);

    useEffect(() => {
        rbRef.current?.collider(0)?.setEnabled(!isDead);
        if (isDead) {
            lastPosRef.current = null;
            snowLastPosRef.current = null;
            wasCollidingRef.current = false;
        }
    }, [isDead]);

    const noisyGeometry = getSharedNoisySnowballGeometry();

    // Creates the Snowball wrapper around the rigid body and registers it as a koota
    // entity so other ECS systems (growth, collision, hit processing) can query it;
    // cleans up the entity/ref on unmount.
    useEffect(() => {
        if (!rbRef.current) return;

        const snowball = new Snowball(rbRef.current);
        snowballRef.current = snowball;
        if (!visualRef.current) return;
        const entity = kootaWorld.spawn(
          SnowballRef(snowball),
          ThreeRef(visualRef.current),
          ReceivesPlanetLightBounce(),
        );

        return () => {
            entity.destroy();
            snowballRef.current = null;
        };
    }, [kootaWorld]);

    return (
        <>
            {/* 물리 바디 — 충돌 감지 전용 */}
            <RigidBody ref={rbRef} type="kinematicPosition" colliders={false}>
                <BallCollider args={[snowballSettings.initialRadius]} sensor collisionGroups={COLLISION_GROUPS.SNOWBALL} />
            </RigidBody>

            {/* 비주얼 그룹 — priority 1 useFrame에서 직접 위치 세팅 (kinematic interpolation 버그 우회) */}
            <group ref={visualRef} visible={!isDead}>
                <mesh
                    ref={(mesh) => {
                        meshRef.current = mesh;
                        mesh?.layers.set(WATER_DEPTH_EXCLUDED_LAYER);
                    }}
                    castShadow
                    receiveShadow
                    geometry={noisyGeometry}
                    dispose={null}
                >
                    <SnowballMaterial />
                </mesh>
            </group>

            {/* visualRef 밖에 렌더링 — 터진 파편이 계속 굴러가는 눈덩이를 따라가지 않고 월드 공간에 남도록.
                frustumCulled=false: 위치를 매 프레임 직접 갱신하지만 바운딩 스피어는 마운트 시점(주차 위치)
                한 번만 계산되므로, 끄지 않으면 영원히 화면 밖으로 컬링된다 */}
            <points geometry={collisionPopEmitter.geometry} material={collisionPopEmitter.material} frustumCulled={false} />
        </>
    );
}
