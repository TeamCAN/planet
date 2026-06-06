import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BallCollider, RapierRigidBody, RigidBody } from "@react-three/rapier";
import { snowballSettings } from "./constants";
import * as THREE from "three";
import { useSnowballStore } from "./stores/useSnowballStore";
import { useWorld } from "koota/react";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { NetworkRef } from "@/core/traits/NetworkRef";
import { SnowballRef, SnowballObject } from "@/core/traits/SnowballRef";
import { useNetworkStore } from "@/features/network/usePeerNetwork";
import { SnowballHit } from "@/core/events/SnowballHit";
import { COLLISION_GROUPS } from "@/global/constants";
import type { Entity } from "koota";
import { useDissolveEntry } from "@/features/graphic/hooks/useDissolveEntry";

export default function SnowballRenderer() {
    const kootaWorld = useWorld();
    const rbRef = useRef<RapierRigidBody>(null!);
    const meshRef = useRef<THREE.Mesh>(null!);
    // store.radius와 mesh/collider 사이의 마지막 동기화 값. 변화 감지용.
    const lastSyncedRadius = useRef(snowballSettings.initialRadius);

    // UUID: 이 눈덩이의 고유 ID (컴포넌트 생명주기 동안 고정)
    const snowballId = useRef(crypto.randomUUID());
    // SnowballRef ECS 엔티티 참조
    const snowballEntityRef = useRef<ReturnType<typeof kootaWorld.spawn> | null>(null);

    const myPeerId = useNetworkStore(state => state.myPeerId);

    // 눈덩이 등장 시 dissolve 효과
    useDissolveEntry(meshRef, {
        duration: 3,
        freq: 10.0,
        edgeColor: '#7cf3ff',
        edgeIntensity: 2.5,
    });

    // === SnowballRef 엔티티 스폰 ===
    useEffect(() => {
        if (!rbRef.current) return;
        const timeoutId = setTimeout(() => {
            snowballEntityRef.current = kootaWorld.spawn(
                SnowballRef(new SnowballObject(snowballId.current, rbRef.current))
            );
        }, 10);
        return () => {
            clearTimeout(timeoutId);
            snowballEntityRef.current?.destroy();
        };
    }, [kootaWorld]);

    useFrame(() => {
        if (!rbRef.current) return;

        const radius = useSnowballStore.getState().radius;
        if (radius === lastSyncedRadius.current) return;

        lastSyncedRadius.current = radius;

        if (meshRef.current) {
            const scale = radius / snowballSettings.initialRadius;
            meshRef.current.scale.setScalar(scale);
        }

        if (rbRef.current.numColliders() > 0) {
            rbRef.current.collider(0).setRadius(radius);
        }

        if (snowballEntityRef.current) {
            const ref = snowballEntityRef.current.get(SnowballRef);
            if (ref) ref.radius = radius;
        }
    });

    const handleCollisionEnter = ({ other }: { other: { rigidBodyObject?: { userData?: unknown } | null } }) => {
        const targetPeerId = (other.rigidBodyObject?.userData as { peerId?: string } | undefined)?.peerId ?? '';
        const pos = rbRef.current.translation();

        // 공격자(로컬 플레이어) 엔티티 조회
        let ownerEntity: Entity | null = null;
        kootaWorld.query(IsPlayer).updateEach((_, entity) => {
            ownerEntity = entity;
        });

        // 피격자(원격 플레이어) 엔티티 조회 — peerId 일치 여부로 찾기
        let targetEntity: Entity | null = null;
        if (targetPeerId) {
            kootaWorld.query(NetworkRef).updateEach(([netRef], entity) => {
                if (netRef.peerId === targetPeerId) {
                    targetEntity = entity;
                }
            });
        }

        kootaWorld.spawn(
            SnowballHit({
                ownerEntity,
                targetEntity,
                hitPosition: { x: pos.x, y: pos.y, z: pos.z },
                impactRadius: useSnowballStore.getState().radius,
                timestamp: Date.now(),
                ownerProcessed: false,
                targetProcessed: targetEntity === null,
            })
        );
    };

    return (
        <RigidBody
            ref={rbRef}
            type="kinematicPosition"
            colliders={false}
            onCollisionEnter={handleCollisionEnter}
            // userData: 상대방의 눈덩이가 이쪽을 식별할 때 사용
            userData={{ snowballId: snowballId.current, ownerPeerId: myPeerId }}
        >
            <BallCollider args={[snowballSettings.initialRadius]} collisionGroups={COLLISION_GROUPS.SNOWBALL} />

            <mesh ref={meshRef} castShadow receiveShadow>
                <sphereGeometry args={[snowballSettings.initialRadius, 32, 32]} />
                <meshStandardMaterial color="#ffffff" roughness={0.8} />
            </mesh>
        </RigidBody>
    );
}
