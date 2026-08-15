import { useRef, useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { BallCollider, RapierRigidBody, RigidBody } from "@react-three/rapier";
import { COLLISION_GROUPS } from "@/global/constants";
import { useSnowballStore } from "./stores/useSnowballStore";
import { useWorld } from "koota/react";
import { SnowballRef, Snowball } from "@/core/traits/SnowballRef";
import { snowballSettings } from "./constants";
import { createNoisySnowballGeometry } from "./utils/createNoisySnowballGeometry";
import { SnowDepthField, useSnowImpactHillStore } from "@/features/planet/snow";
import { planetSettings } from "@/features/planet/constants";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import * as THREE from "three";
import { ThreeRef } from '@/core/traits/ThreeRef';
import { ReceivesPlanetLightBounce } from '@/core/traits/ReceivesPlanetLightBounce';
import { StandardNodeMaterial } from '@/features/graphic/materials/StandardNodeMaterial';
import { WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';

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

    const visualRef = useRef<THREE.Group>(null);
    const meshRef = useRef<THREE.Mesh>(null);
    const lastPosRef = useRef<THREE.Vector3 | null>(null);
    const rollQuat = useRef(new THREE.Quaternion());
    const trailSeqRef = useRef(0);
    const peerId = useNetworkStore((state) => state.playerId);
    const syncSnowTrail = useNetworkStore((state) => state.syncSnowTrail);
    const requestSnowImpactHillCarve = useNetworkStore((state) => state.requestSnowImpactHillCarve);

    // snow carving용 직전 프레임 위치
    const snowLastPosRef = useRef<THREE.Vector3 | null>(null);
    const snowLastStampTimeRef = useRef(0);

    // 굴림 애니메이션 (기본 priority — 시스템과 같은 우선순위에서 거리 계산)
    useFrame(() => {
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

    // Applies the snowball's simulated position/rotation/scale to the visual group,
    // running at low priority (-100) so it executes after physics/systems have updated
    useFrame(() => {
        const snowball = snowballRef.current;
        if (!snowball || !visualRef.current || !meshRef.current) return;

        visualRef.current.position.copy(snowball.targetPosition);
        visualRef.current.quaternion.copy(snowball.targetRotation);
        meshRef.current.scale.setScalar(snowball.radius);
    }, -100);

    // Build the noisy sphere geometry once and reuse it across re-renders
    const noisyGeometry = useMemo(() => createNoisySnowballGeometry(), []);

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
            <group ref={visualRef}>
                <mesh
                    ref={(mesh) => {
                        meshRef.current = mesh;
                        mesh?.layers.set(WATER_DEPTH_EXCLUDED_LAYER);
                    }}
                    castShadow
                    receiveShadow
                    geometry={noisyGeometry}
                >
                    <StandardNodeMaterial color="#ffffff" roughness={0.8} />
                </mesh>
                <SnowballEffects snowballRef={snowballRef} />
            </group>
        </>
    );
}

// Visual-only feedback (glow ring / drag ring) shown while the snowball is
// accelerating or decelerating, sized to match the current snowball radius.
function SnowballEffects({ snowballRef }: { snowballRef: React.MutableRefObject<Snowball | null> }) {
    const isAccelerating = useSnowballStore(state => state.isAccelerating);
    const isDecelerating = useSnowballStore(state => state.isDecelerating);
    const accelRef = useRef<THREE.Mesh>(null);
    const decelRef = useRef<THREE.Mesh>(null);

    // Keep effect mesh scale/position in sync with the snowball's current radius each frame
    useFrame(() => {
        const r = snowballRef.current?.radius ?? snowballSettings.initialRadius;
        if (accelRef.current) accelRef.current.scale.setScalar(r * 1.2);
        if (decelRef.current) {
            decelRef.current.scale.set(r * 1.1, r * 0.3, r * 1.1);
            decelRef.current.position.setY(-r * 0.8);
        }
    });

    return (
        <group>
            {isAccelerating && (
                <mesh
                    ref={(mesh) => {
                        accelRef.current = mesh;
                        mesh?.layers.set(WATER_DEPTH_EXCLUDED_LAYER);
                    }}
                >
                    <sphereGeometry args={[1, 16, 16]} />
                    <meshBasicMaterial color="#aaddff" transparent opacity={0.3} wireframe />
                </mesh>
            )}
            {isDecelerating && (
                <mesh
                    ref={(mesh) => {
                        decelRef.current = mesh;
                        mesh?.layers.set(WATER_DEPTH_EXCLUDED_LAYER);
                    }}
                >
                    <cylinderGeometry args={[1, 1, 1, 16]} />
                    <meshBasicMaterial color="#ffaa55" transparent opacity={0.6} wireframe={true} />
                </mesh>
            )}
        </group>
    );
}
