import { useRef, useEffect, useLayoutEffect } from 'react';
import { RigidBody, RapierRigidBody, CapsuleCollider, type RapierCollider } from '@react-three/rapier';
import { useFrame } from '@react-three/fiber';
import { useShallow } from 'zustand/react/shallow';
import * as THREE from 'three';
import { NameTagLabel } from '@/features/nameTag/components/NameTagLabel';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { COLLISION_GROUPS } from '@/global/constants';
import { useDissolveEntry } from '../graphic/hooks/useDissolveEntry';
import { useRemoteSnowballStore } from '../snowball/stores/useRemoteSnowballStore';
import RemoteSnowballRenderer from '../snowball/RemoteSnowballRenderer';
import {
    remoteInterpolatedPositions,
    remoteInterpolatedRotations,
    remoteNetworkTransforms,
} from './remotePlayerRegistry';
import { usePlanetLightBounceEntity } from '@/core/hooks/usePlanetLightBounceEntity';
import { playerSettings } from '@/features/player/constants';
import {
    PLAYER_NAME_TAG_HEIGHT,
    ProceduralPlayerModel,
} from '@/features/player/components/ProceduralPlayerModel';
import { getPlayerColor } from '@/features/player/playerColor';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import type { NetworkTransform } from '@/features/network/types';
import { StunStars } from '@/features/graphic/effects/StunStars';
import { useRemotePlayerStore } from './stores/useRemotePlayerStore';
import { useSpawnProtectionStore } from '@/features/spawn/stores/useSpawnProtectionStore';
import { applyBodyScale, clampBodyScale } from '@/features/player/bodyScale';
import { registerRemoteAvatar, type RemoteAvatarVisualState } from './remoteAvatarCulling';

const _remoteUp = new THREE.Vector3();
const _remoteForward = new THREE.Vector3();
const _remoteProjectedForward = new THREE.Vector3();
const _remoteTarget = new THREE.Vector3();
const _remoteLookObject = new THREE.Object3D();
const _standingScale = new THREE.Vector3(1, 1, 1);
const _proneScale = new THREE.Vector3(
    playerSettings.proneVisualScale.x,
    playerSettings.proneVisualScale.y,
    playerSettings.proneVisualScale.z,
);
const _visualOffset = new THREE.Vector3();
const _targetScale = new THREE.Vector3();
const MIN_FORWARD_LENGTH_SQ = 0.000001;
const MAX_REMOTE_ANIMATION_SPEED = 22;

// Props for rendering a single remote player, using the latest network transform received.
interface RemotePlayerProps {
    peerId: string;
    initialTransform: NetworkTransform;
    active?: boolean;
}

// 보간(interpolation) 속도 조절 상수
// 값이 클수록 빠르게 목표 위치에 도달 (0~1 사이 권장)
const INTERPOLATION_DAMPING = 13.4;
// Farther than any player covers between two transforms, even dashing or knocked back.
const TELEPORT_DISTANCE_SQ = 25 * 25;

function RemoteSnowballSlot({ peerId }: { peerId: string }) {
    const shape = useRemoteSnowballStore(useShallow((state) => {
        const snowball = state.snowballs[peerId];
        return snowball
            ? {
                snowballId: snowball.snowballId,
                radius: snowball.radius,
                isInvulnerable: snowball.isInvulnerable === true,
            }
            : null;
    }));
    if (!shape) return null;
    return (
        <RemoteSnowballRenderer
            ownerPeerId={peerId}
            snowballId={shape.snowballId}
            radius={shape.radius}
            isInvulnerable={shape.isInvulnerable}
            parented
        />
    );
}

// Renders a remote player's kinematic rigid body, smoothly interpolating toward the latest
// network transform each frame and exposing the interpolated pose via the shared registry.
export default function RemotePlayerRenderer({ peerId, initialTransform, active = true }: RemotePlayerProps) {
    const appearance = useRemotePlayerStore(state => state.remotePlayers[peerId]?.appearance ?? initialTransform.appearance);
    const playerColors = useNetworkStore(state => state.playerColors);
    const { position, rotation } = initialTransform;
    // groupRef 대신 rbRef를 중심으로 제어합니다.
    const rbRef = useRef<RapierRigidBody>(null);
    const colliderRef = useRef<RapierCollider>(null);
    const nameMeta = useNameTagStore(state => state.nameTags[peerId]);
    const displayName = nameMeta?.displayName ?? peerId.slice(0, 8);
    const isInvulnerable = useRemoteSnowballStore(
        state => state.snowballs[peerId]?.isInvulnerable === true,
    );
    const isSpawnProtected = useSpawnProtectionStore(state => state.protectedPlayers[peerId] === true);
    const isDead = useRemotePlayerStore(state => state.remoteHealth[peerId]?.hp === 0);

    useEffect(() => {
        colliderRef.current?.setEnabled(!isDead);
    }, [isDead]);

    const targetPositionRef = useRef(new THREE.Vector3(position.x, position.y, position.z));
    const currentPositionRef = useRef(new THREE.Vector3(position.x, position.y, position.z));
    const targetRotationRef = useRef(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w));
    const currentRotationRef = useRef(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w));
    const surfaceRotationRef = useRef(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w));
    const stableForwardRef = useRef(new THREE.Vector3(0, 0, 1));
    const previousPositionRef = useRef<THREE.Vector3 | null>(null);
    const motionSpeedRef = useRef(0);
    const isProneRef = useRef(initialTransform.isProne ?? false);
    const bodyScaleRef = useRef(clampBodyScale(initialTransform.bodyScale));

    const meshRef = useRef<THREE.Group>(null);
    const avatarRef = useRef<THREE.Group>(null);
    const visualStateRef = useRef<RemoteAvatarVisualState>({ visible: true, animationInterval: 0 });
    useLayoutEffect(() => {
        if (!avatarRef.current) return;
        return registerRemoteAvatar(avatarRef.current, () => active, visualStateRef.current, () => remoteInterpolatedPositions.get(peerId));
    }, [active, peerId]);
    usePlanetLightBounceEntity(meshRef);
     // 플레이어 입장 시 dissolve 효과로 등장
    useDissolveEntry(meshRef, {
      enabled: active,
      duration: 3.0,
      freq: 4.0,
      edgeIntensity: 2.0,
    });

    // Clean up this peer's entries from the shared registry when the renderer unmounts.
    useEffect(() => {
        return () => {
            remoteInterpolatedPositions.delete(peerId);
            remoteInterpolatedRotations.delete(peerId);
            remoteNetworkTransforms.delete(peerId);
        };
    }, [peerId]);

    // Each frame, ease the current position/rotation toward the target and push the
    // result into both the kinematic rigid body and the shared interpolation registry.
    useFrame((_, delta) => {
        const latestTransform = remoteNetworkTransforms.get(peerId);
        if (latestTransform) {
            targetPositionRef.current.set(
                latestTransform.position.x,
                latestTransform.position.y,
                latestTransform.position.z,
            );
            targetRotationRef.current.set(
                latestTransform.rotation.x,
                latestTransform.rotation.y,
                latestTransform.rotation.z,
                latestTransform.rotation.w,
            );
            isProneRef.current = latestTransform.isProne ?? false;
            bodyScaleRef.current = clampBodyScale(latestTransform.bodyScale);
        }

        // A jump this large is a respawn or recovery teleport, not movement: snap instead of
        // gliding across the planet for the next second.
        const teleported = currentPositionRef.current.distanceToSquared(targetPositionRef.current) > TELEPORT_DISTANCE_SQ;
        if (teleported) {
            currentPositionRef.current.copy(targetPositionRef.current);
            currentRotationRef.current.copy(targetRotationRef.current);
            previousPositionRef.current?.copy(targetPositionRef.current);
            motionSpeedRef.current = 0;
        } else {
            const interpolationAlpha = 1 - Math.exp(-delta * INTERPOLATION_DAMPING);
            currentPositionRef.current.lerp(targetPositionRef.current, interpolationAlpha);
            currentRotationRef.current.slerp(targetRotationRef.current, interpolationAlpha);
        }

        if (previousPositionRef.current && delta > 0) {
            const measuredSpeed = Math.min(
                currentPositionRef.current.distanceTo(previousPositionRef.current) / delta,
                MAX_REMOTE_ANIMATION_SPEED,
            );
            motionSpeedRef.current = THREE.MathUtils.damp(
                motionSpeedRef.current,
                measuredSpeed,
                10,
                delta,
            );
        } else {
            previousPositionRef.current = new THREE.Vector3();
        }
        previousPositionRef.current.copy(currentPositionRef.current);

        _remoteUp.copy(currentPositionRef.current).normalize();
        if (_remoteUp.lengthSq() < 0.000001) _remoteUp.set(0, 1, 0);

        _remoteProjectedForward
            .set(0, 0, 1)
            .applyQuaternion(currentRotationRef.current)
            .projectOnPlane(_remoteUp);

        if (_remoteProjectedForward.lengthSq() >= MIN_FORWARD_LENGTH_SQ) {
            stableForwardRef.current.copy(_remoteProjectedForward).normalize();
        } else {
            stableForwardRef.current.projectOnPlane(_remoteUp);
            if (stableForwardRef.current.lengthSq() < MIN_FORWARD_LENGTH_SQ) {
                stableForwardRef.current.set(0, 0, 1).projectOnPlane(_remoteUp);
            }
            if (stableForwardRef.current.lengthSq() < MIN_FORWARD_LENGTH_SQ) {
                stableForwardRef.current.set(1, 0, 0).projectOnPlane(_remoteUp);
            }
            stableForwardRef.current.normalize();
        }

        _remoteForward.copy(stableForwardRef.current);
        _remoteTarget.copy(currentPositionRef.current).add(_remoteForward);
        _remoteLookObject.position.copy(currentPositionRef.current);
        _remoteLookObject.up.copy(_remoteUp);
        _remoteLookObject.lookAt(_remoteTarget);
        surfaceRotationRef.current.copy(_remoteLookObject.quaternion);

        if (rbRef.current) {
            if (teleported) {
                // A kinematic step across the planet would sweep (and shove) everything in between.
                rbRef.current.setTranslation(currentPositionRef.current, true);
                rbRef.current.setRotation(surfaceRotationRef.current, true);
            } else {
                rbRef.current.setNextKinematicTranslation(currentPositionRef.current);
                rbRef.current.setNextKinematicRotation(surfaceRotationRef.current);
            }
        }

        if (meshRef.current) {
            _targetScale.copy(isProneRef.current ? _proneScale : _standingScale);
            _visualOffset.set(0, isProneRef.current ? playerSettings.proneVisualYOffset : 0, 0);
            applyBodyScale(_targetScale, _visualOffset, bodyScaleRef.current);
            meshRef.current.scale.lerp(_targetScale, 1 - Math.exp(-delta * 14));
            meshRef.current.position.lerp(_visualOffset, 1 - Math.exp(-delta * 14));
        }

        // 레지스트리 업데이트 (다른 ECS 시스템 등에서 참조용)
        let regPos = remoteInterpolatedPositions.get(peerId);
        if (!regPos) {
            regPos = new THREE.Vector3();
            remoteInterpolatedPositions.set(peerId, regPos);
        }
        regPos.copy(currentPositionRef.current);

        let regRot = remoteInterpolatedRotations.get(peerId);
        if (!regRot) {
            regRot = new THREE.Quaternion();
            remoteInterpolatedRotations.set(peerId, regRot);
        }
        regRot.copy(surfaceRotationRef.current);
    });

    return (
        <RigidBody
            ref={rbRef}
            type="kinematicPosition"
            colliders={false}
            enabledRotations={[true, true, true]}
            collisionGroups={isInvulnerable
                ? COLLISION_GROUPS.REMOTE_PLAYER_INVULNERABLE
                : COLLISION_GROUPS.REMOTE_PLAYER}
            userData={{ peerId }}
        >
            <CapsuleCollider
                ref={colliderRef}
                args={[playerSettings.standingCollider.halfHeight, playerSettings.standingCollider.radius]}
                friction={playerSettings.colliderFriction}
                collisionGroups={isInvulnerable
                    ? COLLISION_GROUPS.REMOTE_PLAYER_INVULNERABLE
                    : COLLISION_GROUPS.REMOTE_PLAYER}
            />

            <group ref={avatarRef} name="remote-player-avatar">
                <group position={[0, PLAYER_NAME_TAG_HEIGHT, 0]} userData={{ remoteAvatarLabel: true }}>
                    {!isDead && <NameTagLabel displayName={displayName} peerId={peerId} />}
                </group>
                <ProceduralPlayerModel
                    appearance={appearance}
                    hitPlayerId={peerId}
                    rootRef={meshRef}
                    motionSpeedRef={motionSpeedRef}
                    bodyColor={getPlayerColor(peerId, playerColors)}
                    sampleGround={false}
                    visualLod
                    visualStateRef={visualStateRef}
                    isInvulnerable={isInvulnerable || isSpawnProtected}
                    isDead={isDead}
                />
                <StunStars playerId={peerId} visualStateRef={visualStateRef} />
            </group>
            {!isDead && <RemoteSnowballSlot peerId={peerId} />}
        </RigidBody>
    );
}
