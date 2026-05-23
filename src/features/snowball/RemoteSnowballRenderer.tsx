import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { SnowballHit } from '@/core/events/SnowballHit';
import { snowballSettings } from './constants';
import type { SnowballSyncPayload } from '@/features/network/types';
import type { Entity } from 'koota';
import { createNoisySnowballGeometry } from './utils/createNoisySnowballGeometry';
import { remoteInterpolatedPositions, remoteInterpolatedRotations } from '@/features/player/remotePlayerRegistry';

const _rDelta = new THREE.Vector3();
const _rAxis = new THREE.Vector3();
const _rLocalDir = new THREE.Vector3();
const _rParentInvQuat = new THREE.Quaternion();
const _rDeltaQ = new THREE.Quaternion();
const _offset = new THREE.Vector3();
const _lift = new THREE.Vector3();
const _snowballPos = new THREE.Vector3();
const _snowballRot = new THREE.Quaternion();
const _rollPos = new THREE.Vector3();
const _rollBasisRot = new THREE.Quaternion();

interface RemoteSnowballRendererProps {
    snowball: SnowballSyncPayload;
    parented?: boolean;
}

function RemoteSnowballRenderer({ snowball, parented = false }: RemoteSnowballRendererProps) {
    const { ownerPeerId, radius } = snowball;
    const kootaWorld = useWorld();
    const visualRef = useRef<THREE.Group>(null);
    const meshRef = useRef<THREE.Mesh>(null);
    const rollQuat = useRef(new THREE.Quaternion());
    const lastRollPosRef = useRef<THREE.Vector3 | null>(null);
    const isOverlappingLocalPlayerRef = useRef(false);
    const noisyGeometry = useMemo(() => createNoisySnowballGeometry(), []);

    useFrame(() => {
        const playerPos = remoteInterpolatedPositions.get(ownerPeerId);
        const playerRot = remoteInterpolatedRotations.get(ownerPeerId);
        if (!parented && (!playerPos || !playerRot)) return;

        const zOffset = snowballSettings.pushOffset + radius;
        if (parented) {
            _offset.set(0, 0, zOffset);
            _lift.set(0, 1, 0).multiplyScalar(Math.max(0, radius - snowballSettings.initialRadius));
            _snowballPos.copy(_offset).add(_lift);
            _snowballRot.identity();
        } else {
            _offset.set(0, 0, zOffset).applyQuaternion(playerRot!);
            _lift.set(0, 1, 0).applyQuaternion(playerRot!).multiplyScalar(Math.max(0, radius - snowballSettings.initialRadius));
            _snowballPos.copy(playerPos!).add(_offset).add(_lift);
            _snowballRot.copy(playerRot!);
        }

        if (visualRef.current) {
            visualRef.current.position.copy(_snowballPos);
            visualRef.current.quaternion.copy(_snowballRot);
        }
        if (meshRef.current) {
            meshRef.current.scale.setScalar(radius);
            if (parented && visualRef.current) {
                visualRef.current.getWorldPosition(_rollPos);
                if (playerRot) {
                    _rollBasisRot.copy(playerRot);
                } else {
                    _rollBasisRot.identity();
                }
            } else {
                _rollPos.copy(_snowballPos);
                _rollBasisRot.copy(_snowballRot);
            }

            if (!lastRollPosRef.current) {
                lastRollPosRef.current = _rollPos.clone();
            } else {
                _rDelta.subVectors(_rollPos, lastRollPosRef.current);
                const dist = _rDelta.length();
                lastRollPosRef.current.copy(_rollPos);

                if (dist >= 0.001) {
                    _rDelta.divideScalar(dist);
                    _rParentInvQuat.copy(_rollBasisRot).conjugate();
                    _rLocalDir.copy(_rDelta).applyQuaternion(_rParentInvQuat);

                    _rAxis.set(_rLocalDir.z, 0, -_rLocalDir.x);
                    const axisLen = _rAxis.length();
                    if (axisLen >= 0.001) {
                        _rAxis.divideScalar(axisLen);
                        _rDeltaQ.setFromAxisAngle(_rAxis, dist / radius);
                        rollQuat.current.premultiply(_rDeltaQ).normalize();
                        meshRef.current.quaternion.copy(rollQuat.current);
                    }
                }
            }
        }

        const localPlayerHit: { entity: Entity | null; position: THREE.Vector3 | null } = {
            entity: null,
            position: null,
        };
        kootaWorld.query(IsPlayer, CharacterRef).updateEach(([, ctrl], entity) => {
            localPlayerHit.entity = entity;
            localPlayerHit.position = ctrl.targetTranslation
                ? new THREE.Vector3(ctrl.targetTranslation.x, ctrl.targetTranslation.y, ctrl.targetTranslation.z)
                : new THREE.Vector3(ctrl.position.x, ctrl.position.y, ctrl.position.z);
        });

        if (!localPlayerHit.entity || !localPlayerHit.position) return;

        const hitPosition = parented && visualRef.current
            ? visualRef.current.getWorldPosition(_offset)
            : _snowballPos;
        const hitDistance = radius + 0.75;
        const isOverlapping = localPlayerHit.position.distanceTo(hitPosition) <= hitDistance;
        if (!isOverlapping) {
            isOverlappingLocalPlayerRef.current = false;
            return;
        }

        if (isOverlappingLocalPlayerRef.current) return;
        isOverlappingLocalPlayerRef.current = true;

        kootaWorld.spawn(
            SnowballHit({
                ownerEntity: null,
                targetEntity: localPlayerHit.entity,
                hitPosition: { x: hitPosition.x, y: hitPosition.y, z: hitPosition.z },
                impactRadius: radius,
                timestamp: Date.now(),
                ownerProcessed: true,
                targetProcessed: false,
            })
        );
    }, 1);

    return (
        <group ref={visualRef}>
            <mesh ref={meshRef} castShadow receiveShadow geometry={noisyGeometry}>
                <meshStandardMaterial color="#b0e0ff" roughness={0.8} />
            </mesh>
        </group>
    );
}

export default memo(RemoteSnowballRenderer, (prev, next) => (
    prev.snowball.snowballId === next.snowball.snowballId &&
    prev.snowball.ownerPeerId === next.snowball.ownerPeerId &&
    prev.snowball.radius === next.snowball.radius
));
