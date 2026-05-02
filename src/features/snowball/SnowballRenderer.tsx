import { useRef, useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { BallCollider, RapierRigidBody, RigidBody } from "@react-three/rapier";
import { COLLISION_GROUPS } from "@/global/constants";
import { useSnowballStore } from "./stores/useSnowballStore";
import { useWorld } from "koota/react";
import { SnowballRef } from "@/core/traits/SnowballRef";
import * as THREE from "three";

const _rPos = new THREE.Vector3();
const _rDelta = new THREE.Vector3();
const _rAxis = new THREE.Vector3();
const _rLocalDir = new THREE.Vector3();
const _rParentInvQuat = new THREE.Quaternion();
const _rDeltaQ = new THREE.Quaternion();

export default function SnowballRenderer() {
    const kootaWorld = useWorld();
    const rbRef = useRef<RapierRigidBody>(null!);

    // 스토어에서 직접 반지름만 가져와 렌더링에 사용 (계산은 시스템에서 수행)
    const radius = useSnowballStore(state => state.radius);

    const meshRef = useRef<THREE.Mesh>(null);
    const lastPosRef = useRef<THREE.Vector3 | null>(null);
    const rollQuat = useRef(new THREE.Quaternion());

    useFrame(() => {
        if (!rbRef.current || !meshRef.current) return;

        const t = rbRef.current.translation();
        _rPos.set(t.x, t.y, t.z);

        if (!lastPosRef.current) {
            lastPosRef.current = _rPos.clone();
            return;
        }

        _rDelta.subVectors(_rPos, lastPosRef.current);
        const dist = _rDelta.length();
        lastPosRef.current.copy(_rPos);

        if (dist < 0.001) return;

        _rDelta.divideScalar(dist);

        // 부모(RigidBody)의 역회전으로 이동 방향을 로컬 공간으로 변환
        const rot = rbRef.current.rotation();
        _rParentInvQuat.set(rot.x, rot.y, rot.z, rot.w).conjugate();
        _rLocalDir.copy(_rDelta).applyQuaternion(_rParentInvQuat);

        // 로컬 공간에서 굴림 축: cross(localDir, localUp=(0,1,0)) = (-z, 0, x)
        _rAxis.set(_rLocalDir.z, 0, -_rLocalDir.x);
        const axisLen = _rAxis.length();
        if (axisLen < 0.001) return;

        _rAxis.divideScalar(axisLen);
        _rDeltaQ.setFromAxisAngle(_rAxis, dist / radius);
        rollQuat.current.premultiply(_rDeltaQ).normalize();
        meshRef.current.quaternion.copy(rollQuat.current);
    });

    const noisyGeometry = useMemo(() => {
        const geo = new THREE.SphereGeometry(1, 32, 32);
        const pos = geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
            const noise =
                Math.sin(x * 9.3 + y * 7.1) * 0.04 +
                Math.sin(y * 11.7 + z * 8.3) * 0.025 +
                Math.sin(z * 13.1 + x * 10.7) * 0.02;
            pos.setXYZ(i, x * (1 + noise), y * (1 + noise), z * (1 + noise));
        }
        geo.computeVertexNormals();
        return geo;
    }, []);

    // 엔티티 관리용 이펙트
    useEffect(() => {
        if (!rbRef.current) return;

        // SnowballRef 트레이트가 포함된 엔티티 생성
        const entity = kootaWorld.spawn(SnowballRef({ rigidBody: rbRef.current }));

        return () => {
            entity.destroy();
        };
    }, [kootaWorld]);

    return (
        <RigidBody
            ref={rbRef}
            type="kinematicPosition"
            colliders={false}
        >
            {/* 콜라이더와 메쉬는 스토어의 radius에 직접 반응 */}
            <BallCollider args={[radius]} sensor collisionGroups={COLLISION_GROUPS.SNOWBALL} />

            <mesh ref={meshRef} castShadow receiveShadow scale={radius} geometry={noisyGeometry}>
                <meshStandardMaterial color="#ffffff" roughness={0.8} />
            </mesh>

            <SnowballEffects radius={radius} />
        </RigidBody>
    );
}

// 가속/감속 효과를 위한 보조 컴포넌트
function SnowballEffects({ radius }: { radius: number }) {
    const isAccelerating = useSnowballStore(state => state.isAccelerating);
    const isDecelerating = useSnowballStore(state => state.isDecelerating);

    return (
        <group>
            {isAccelerating && (
                <mesh scale={[radius * 1.2, radius * 1.2, radius * 1.2]}>
                    <sphereGeometry args={[1, 16, 16]} />
                    <meshBasicMaterial color="#aaddff" transparent opacity={0.3} wireframe />
                </mesh>
            )}
            {isDecelerating && (
                <mesh scale={[radius * 1.1, radius * 0.3, radius * 1.1]} position={[0, -radius * 0.8, 0]}>
                    <cylinderGeometry args={[1, 1, 1, 16]} />
                    <meshBasicMaterial color="#ffaa55" transparent opacity={0.6} wireframe={true} />
                </mesh>
            )}
        </group>
    );
}
