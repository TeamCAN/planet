import { useRef, useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import { BallCollider, RapierRigidBody, RigidBody } from "@react-three/rapier";
import type { Collider } from "@dimforge/rapier3d-compat";
import { COLLISION_GROUPS } from "@/global/constants";
import { useWorld } from "koota/react";
import { SnowballRef, Snowball } from "@/core/traits/SnowballRef";
import { snowballSettings } from "./constants";
import { useSnowballStore } from "./stores/useSnowballStore";
import { getSharedNoisySnowballGeometry } from "./utils/createNoisySnowballGeometry";
import { SnowDepthField, useSnowImpactHillStore } from "@/features/planet/snow";
import { planetSettings } from "@/features/planet/constants";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import * as THREE from "three";
import { ThreeRef } from '@/core/traits/ThreeRef';
import { ReceivesPlanetLightBounce } from '@/core/traits/ReceivesPlanetLightBounce';
import { SnowballMaterial } from '@/features/graphic/materials/SnowballMaterial';
import { WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';
import { usePlayerDeathStore } from "@/features/player/death";
import SnowballSkidMarks from './SnowballSkidMarks';
import { sound } from '@/features/audio/sound';
import { isCpuFrameProfilerActive, recordCpuCounter, recordCpuSection } from '@/global/utils/cpuFrameProfiler';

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
export default function SnowballRenderer({ spawnSequence = 0, spawnPending = false }: {
    spawnSequence?: number; spawnPending?: boolean;
} = {}) {
    const kootaWorld = useWorld();
    const rbRef = useRef<RapierRigidBody>(null!);
    const snowballRef = useRef<Snowball | null>(null);
    const colliderRef = useRef<Collider | null>(null);
    const colliderRadiusRef = useRef(snowballSettings.initialRadius);

    const visualRef = useRef<THREE.Group>(null);
    const meshRef = useRef<THREE.Mesh>(null);
    const lastPosRef = useRef<THREE.Vector3 | null>(null);
    const rollQuat = useRef(new THREE.Quaternion());
    const rollingAudioRef = useRef<THREE.Audio | null>(null);
    const rollingRequestRef = useRef(false);
    const rollingWantedRef = useRef(false);
    const trailSeqRef = useRef(0);
    const trailInstanceRef = useRef(`${Date.now().toString(36)}:${Math.random().toString(36).slice(2)}`);
    const peerId = useNetworkStore((state) => state.playerId);
    const syncSnowTrail = useNetworkStore((state) => state.syncSnowTrail);
    const requestSnowImpactHillCarve = useNetworkStore((state) => state.requestSnowImpactHillCarve);
    const isDead = usePlayerDeathStore((state) => state.status === 'dead');
    const isInvulnerable = useSnowballStore((state) => state.invulnerableUntil > Date.now());

    // snow carving용 직전 프레임 위치
    const snowLastPosRef = useRef<THREE.Vector3 | null>(null);
    const snowLastStampTimeRef = useRef(0);

    // 굴림 애니메이션 (기본 priority — 시스템과 같은 우선순위에서 거리 계산)
    useFrame(() => {
        if (isDead || spawnPending) {
            rollingWantedRef.current = false;
            if (rollingAudioRef.current?.isPlaying) rollingAudioRef.current.stop();
            rollingAudioRef.current = null;
            return;
        }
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

        const rolling = !snowball.isAirborne && dist > 0.015 && dist < 2;
        rollingWantedRef.current = rolling;
        if (rolling && !rollingAudioRef.current && !rollingRequestRef.current) {
            rollingRequestRef.current = true;
            void sound.play('snowballRoll', { volume: 0.3, loop: true }).then((audio) => {
                rollingRequestRef.current = false;
                if (!rollingWantedRef.current) {
                    if (audio?.isPlaying) audio.stop();
                } else rollingAudioRef.current = audio;
            });
        } else if (!rolling && rollingAudioRef.current) {
            if (rollingAudioRef.current.isPlaying) rollingAudioRef.current.stop();
            rollingAudioRef.current = null;
        }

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
        if (isDead || spawnPending) return;
        const snowball = snowballRef.current;
        if (!snowball) return;
        const currentPos = snowball.targetPosition;

        if (currentPos.lengthSq() < MIN_VALID_SNOW_POSITION_SQ) {
            snowLastPosRef.current = null;
            snowLastStampTimeRef.current = clock.elapsedTime;
            return;
        }

        const profiling = isCpuFrameProfilerActive();
        const updateStartedAt = profiling ? performance.now() : 0;
        SnowDepthField.update(currentPos);
        if (profiling) recordCpuSection('Snow depth update', performance.now() - updateStartedAt);

        if (snowball.isAirborne) {
            snowLastPosRef.current = null;
            snowLastStampTimeRef.current = clock.elapsedTime;
            return;
        }

        if (snowLastPosRef.current) {
            _snowPrev.copy(snowLastPosRef.current);
            const trailDistanceSq = currentPos.distanceToSquared(_snowPrev);
            const maxContinuousDistance = Math.min(100, Math.max(25, snowball.radius * 8));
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

                const stampStartedAt = profiling ? performance.now() : 0;
                SnowDepthField.stampTrail(_snowPrev, currentPos, snowball.radius);
                if (profiling) {
                    recordCpuSection('Snow depth stamp', performance.now() - stampStartedAt);
                    recordCpuCounter('Snow depth stamps', 1);
                }
                syncSnowTrail?.({
                    id: `${trailInstanceRef.current}:${trailSeqRef.current++}`,
                    from: { x: _snowPrev.x, y: _snowPrev.y, z: _snowPrev.z },
                    to: { x: currentPos.x, y: currentPos.y, z: currentPos.z },
                    radius: snowball.radius,
                    sourcePeerId: peerId,
                });
                snowLastPosRef.current.copy(currentPos);
                snowLastStampTimeRef.current = clock.elapsedTime;
            }
        } else {
            snowLastPosRef.current = currentPos.clone();
            snowLastStampTimeRef.current = clock.elapsedTime;
        }
    });

    // 눈덩이 계산(-2) 이후 비주얼 변환 반영
    useFrame(() => {
        if (isDead || spawnPending) return;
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
            colliderRef.current?.setEnabled(!isDead && !isInvulnerable && !spawnPending);
        }
        if (colliderRef.current && Math.abs(colliderRadiusRef.current - snowball.radius) > 0.001) {
            colliderRadiusRef.current = snowball.radius;
            colliderRef.current.setRadius(snowball.radius);
        }
    }, -1);

    useEffect(() => {
        return () => {
            if (rollingAudioRef.current?.isPlaying) rollingAudioRef.current.stop();
            rollingAudioRef.current = null;
        };
    }, []);

    useEffect(() => {
        rbRef.current?.setEnabled(!spawnPending);
        rbRef.current?.collider(0)?.setEnabled(!isDead && !isInvulnerable && !spawnPending);
        if (isDead || spawnPending) {
            rollingWantedRef.current = false;
            lastPosRef.current = null;
            snowLastPosRef.current = null;
        }
    }, [isDead, isInvulnerable, spawnPending]);

    const noisyGeometry = getSharedNoisySnowballGeometry();

    // Creates the Snowball wrapper around the rigid body and registers it as a koota
    // entity so other ECS systems (growth, collision, hit processing) can query it;
    // cleans up the entity/ref on unmount.
    useEffect(() => {
        if (!rbRef.current) return;

        const snowball = new Snowball(rbRef.current);
        snowballRef.current = snowball;
        // Reset life-local state while retaining the prepared mesh/material/buffers.
        lastPosRef.current = null;
        snowLastPosRef.current = null;
        snowLastStampTimeRef.current = 0;
        rollQuat.current.identity();
        meshRef.current?.quaternion.identity();
        colliderRadiusRef.current = snowball.radius;
        colliderRef.current?.setRadius(snowball.radius);
        if (!visualRef.current) return;
        const entity = kootaWorld.spawn(
          SnowballRef(snowball),
          ThreeRef(visualRef.current),
          ReceivesPlanetLightBounce(),
        );

        return () => {
            rollingWantedRef.current = false;
            entity.destroy();
            snowballRef.current = null;
        };
    }, [kootaWorld, spawnSequence]);

    return (
        <>
            {new URLSearchParams(window.location.search).get('skidmarks') !== 'off' && (
                <SnowballSkidMarks snowballRef={snowballRef} enabled={!isDead && !spawnPending} resetKey={spawnSequence} />
            )}
            {/* 물리 바디 — 충돌 감지 전용 */}
            <RigidBody ref={rbRef} type="kinematicPosition" colliders={false}>
                <BallCollider args={[snowballSettings.initialRadius]} sensor collisionGroups={COLLISION_GROUPS.SNOWBALL} />
            </RigidBody>

            {/* 키네마틱 보간 대신 계산된 변환을 비주얼에 직접 반영 */}
            <group ref={visualRef} visible={!isDead && !spawnPending}>
                <mesh
                    ref={(mesh) => {
                        meshRef.current = mesh;
                        mesh?.layers.set(WATER_DEPTH_EXCLUDED_LAYER);
                    }}
                    castShadow
                    receiveShadow
                    frustumCulled={false}
                    geometry={noisyGeometry}
                    dispose={null}
                >
                    <SnowballMaterial isInvulnerable={isInvulnerable} crackOwnerId={peerId} />
                </mesh>
            </group>

        </>
    );
}
