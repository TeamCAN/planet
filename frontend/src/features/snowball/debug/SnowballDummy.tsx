import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useRapier } from '@react-three/rapier';
import type { World as RapierWorld } from '@dimforge/rapier3d-compat';
import { useWorld } from 'koota/react';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { CharacterRef } from '@/core/traits/CharacterRef';
import RemotePlayerRenderer from '@/features/player/RemotePlayerRenderer';
import { playerSettings } from '@/features/player/constants';
import { remoteNetworkSnowballs, remoteNetworkTransforms } from '@/features/player/remotePlayerRegistry';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import type { NetworkTransform, SnowballImpactPayload, SnowballSyncPayload } from '@/features/network/types';
import { useKillFeedStore } from '@/features/killFeed/stores/useKillFeedStore';
import { snowballSettings } from '../constants';
import { calculateSnowballRadius, MIN_SNOWBALL_SCORE } from '../score';
import { calcRemoteHitDamage } from '../utils/calcRemoteHitDamage';
import { probeSnowballGround } from '../utils/probeSnowballGround';
import { useRemoteSnowballStore } from '../stores/useRemoteSnowballStore';
import { useSnowballStore } from '../stores/useSnowballStore';
import { getHitCooldownRemainingMs, useHitCooldownStore } from '../stores/useHitCooldownStore';
import { getCrackStacks, useCrackStackStore } from '../stores/useCrackStackStore';
import { useSnowballDummyStore } from './useSnowballDummyStore';

const DUMMY_PEER_ID = 'debug-snowball-dummy';
const DUMMY_NAME = '더미';
// 오프라인이라 playerId가 비어 있으면 쿨다운 표·이름표 배지가 동작하지 않아 임시 id를 쓴다.
const LOCAL_DEBUG_PLAYER_ID = 'local-debug-player';
const SPAWN_DISTANCE = 14;
// 서버 applySnowballImpact의 넉백 거리와 같다.
const KNOCKBACK_DISTANCE = 4.5;
const DEATH_REMOVE_DELAY_MS = 800;
const BODY_CENTER_HEIGHT = playerSettings.standingCollider.halfHeight + playerSettings.standingCollider.radius;

const _up = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _candidate = new THREE.Vector3();
const _grounded = new THREE.Vector3();
const _basis = new THREE.Matrix4();
const _rotation = new THREE.Quaternion();

/**
 * Leva로 소환하는 로컬 테스트용 더미. 서버 없이 프론트만으로 눈덩이 전투를 확인하기 위한 것이다.
 *
 * 내 쪽 가격 판정(대시·정면·쿨다운·상호 대시)은 실제 코드를 그대로 탄다. 더미를 향한 impact만
 * 가로채서, 서버(확정·무적·쿨다운)와 피격자 클라이언트(질량비 피해·사망)가 할 일을 대신한다.
 */
export default function SnowballDummy() {
    const spawned = useSnowballDummyStore((state) => state.spawned);
    const spawnKey = useSnowballDummyStore((state) => state.spawnKey);
    const spawnScore = useSnowballDummyStore((state) => state.spawnScore);
    if (!spawned) return null;
    return <DummyInstance key={spawnKey} initialScore={spawnScore} />;
}

interface DummyPose {
    body: THREE.Vector3;
    facing: THREE.Vector3; // 더미가 바라보는 방향(소환 시 플레이어 쪽). 눈덩이가 이 앞에 놓인다.
}

function DummyInstance({ initialScore }: { initialScore: number }) {
    const kootaWorld = useWorld();
    const { world: rapierWorld } = useRapier();
    const [pose] = useState<DummyPose | null>(() => createSpawnPose(kootaWorld, rapierWorld));
    const scoreRef = useRef(initialScore);
    const invulnerableUntilRef = useRef(0);
    const deadRef = useRef(false);

    useEffect(() => {
        if (!pose) return;
        const timers = new Set<ReturnType<typeof setTimeout>>();
        const later = (callback: () => void, ms: number) => {
            const timer = setTimeout(() => { timers.delete(timer); callback(); }, ms);
            timers.add(timer);
        };

        const fallbackPlayerId = !useNetworkStore.getState().playerId;
        if (fallbackPlayerId) useNetworkStore.setState({ playerId: LOCAL_DEBUG_PLAYER_ID });

        const publish = () => {
            const radius = calculateSnowballRadius(scoreRef.current);
            remoteNetworkTransforms.set(DUMMY_PEER_ID, toTransform(pose));
            _candidate.copy(pose.body).addScaledVector(pose.facing, snowballSettings.pushOffset + radius);
            const ballCenter = groundCenter(rapierWorld, _candidate, radius, _grounded);
            const snowball: SnowballSyncPayload = {
                snowballId: `${DUMMY_PEER_ID}-snowball`,
                ownerPeerId: DUMMY_PEER_ID,
                radius,
                totalScore: scoreRef.current,
                velocity: 0,
                isDashing: false,
                isInvulnerable: invulnerableUntilRef.current > Date.now(),
                position: { x: ballCenter.x, y: ballCenter.y, z: ballCenter.z },
            };
            remoteNetworkSnowballs.set(DUMMY_PEER_ID, snowball);
            useRemoteSnowballStore.getState().updateSnowball(snowball);
        };

        // 서버가 하는 확정(전역 무적·공격자별 쿨다운)과 피격자가 하는 처리(질량비 피해·사망)를 대신한다.
        const confirmHit = (impact: SnowballImpactPayload) => {
            const now = Date.now();
            if (deadRef.current || invulnerableUntilRef.current > now) return;
            const attackerId = useNetworkStore.getState().playerId;
            if (getHitCooldownRemainingMs(attackerId, DUMMY_PEER_ID, now) > 0) return;
            useHitCooldownStore.getState().recordConfirmedHit(attackerId, DUMMY_PEER_ID, now);
            useCrackStackStore.getState().recordConfirmedHit(DUMMY_PEER_ID, undefined, now);
            const shattered = getCrackStacks(DUMMY_PEER_ID, now) >= snowballSettings.crackStackThreshold;

            const attackerScore = impact.attackerScore ?? useSnowballStore.getState().score;
            scoreRef.current = Math.max(MIN_SNOWBALL_SCORE,
                scoreRef.current - calcRemoteHitDamage(scoreRef.current, attackerScore));

            _up.copy(pose.body).normalize();
            _forward.set(impact.direction.x, impact.direction.y, impact.direction.z).projectOnPlane(_up);
            if (_forward.lengthSq() > 0.000001) {
                _candidate.copy(pose.body).addScaledVector(_forward.normalize(), KNOCKBACK_DISTANCE);
                pose.body.copy(groundCenter(rapierWorld, _candidate, BODY_CENTER_HEIGHT, _grounded));
            }

            if (scoreRef.current <= MIN_SNOWBALL_SCORE || shattered) {
                useCrackStackStore.getState().clear(DUMMY_PEER_ID);
                // 실제 사망과 같이 눈덩이는 바로 사라지고, 킬 로그가 뜬 뒤 몸도 치운다.
                deadRef.current = true;
                remoteNetworkSnowballs.delete(DUMMY_PEER_ID);
                useRemoteSnowballStore.getState().removeSnowball(DUMMY_PEER_ID);
                remoteNetworkTransforms.set(DUMMY_PEER_ID, toTransform(pose));
                useKillFeedStore.getState().push(attackerId, DUMMY_PEER_ID);
                later(() => useSnowballDummyStore.getState().remove(), DEATH_REMOVE_DELAY_MS);
                return;
            }

            invulnerableUntilRef.current = now + snowballSettings.invulnerabilityDuration * 1000;
            publish();
            // 무적 해제도 실제처럼 false 스냅샷으로 알린다. 원격 무적 미러가 다음 무적을 받으려면 필요하다.
            later(() => { if (!deadRef.current) publish(); }, snowballSettings.invulnerabilityDuration * 1000 + 20);
        };

        const forwardImpact = useNetworkStore.getState().syncSnowballImpact;
        const interceptImpact = (impact: SnowballImpactPayload) => {
            if (impact.targetPeerId === DUMMY_PEER_ID) confirmHit(impact);
            else forwardImpact?.(impact);
        };
        useNetworkStore.setState({ syncSnowballImpact: interceptImpact });
        useNameTagStore.getState().applySync({ peerId: DUMMY_PEER_ID, displayName: DUMMY_NAME, updatedAt: Date.now() });
        publish();

        return () => {
            timers.forEach(clearTimeout);
            if (useNetworkStore.getState().syncSnowballImpact === interceptImpact) {
                useNetworkStore.setState({ syncSnowballImpact: forwardImpact });
            }
            if (fallbackPlayerId && useNetworkStore.getState().playerId === LOCAL_DEBUG_PLAYER_ID) {
                useNetworkStore.setState({ playerId: '' });
            }
            remoteNetworkSnowballs.delete(DUMMY_PEER_ID);
            remoteNetworkTransforms.delete(DUMMY_PEER_ID);
            useRemoteSnowballStore.getState().removeSnowball(DUMMY_PEER_ID);
            useCrackStackStore.getState().clear(DUMMY_PEER_ID);
            useNameTagStore.getState().removeNameTag(DUMMY_PEER_ID);
        };
    }, [pose, rapierWorld]);

    if (!pose) return null;
    return <RemotePlayerRenderer peerId={DUMMY_PEER_ID} initialTransform={toTransform(pose)} />;
}

// 내 캐릭터 정면 SPAWN_DISTANCE 지점의 지면에 세우고, 나를 바라보게 한다.
function createSpawnPose(kootaWorld: ReturnType<typeof useWorld>, rapierWorld: RapierWorld): DummyPose | null {
    let pose: DummyPose | null = null;
    kootaWorld.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
        const position = ctrl.position;
        _up.copy(ctrl.up).normalize();
        _forward.copy(ctrl.planarForward).projectOnPlane(_up).normalize();
        _candidate.set(position.x, position.y, position.z).addScaledVector(_forward, SPAWN_DISTANCE);
        const body = groundCenter(rapierWorld, _candidate, BODY_CENTER_HEIGHT, new THREE.Vector3());
        const facing = new THREE.Vector3(position.x, position.y, position.z).sub(body)
            .projectOnPlane(_up.copy(body).normalize());
        if (facing.lengthSq() < 0.000001) facing.copy(_forward).negate();
        pose = { body, facing: facing.normalize() };
    });
    return pose;
}

// 반지름 radius인 구가 지면에 놓였을 때의 중심. 지면을 못 찾으면 후보 높이를 그대로 쓴다.
function groundCenter(rapierWorld: RapierWorld, candidate: THREE.Vector3, radius: number, target: THREE.Vector3) {
    _up.copy(candidate).normalize();
    if (!probeSnowballGround(rapierWorld, candidate, _up, radius, target)) target.copy(candidate);
    return target;
}

function toTransform(pose: DummyPose): NetworkTransform {
    _up.copy(pose.body).normalize();
    _forward.copy(pose.facing).projectOnPlane(_up).normalize();
    _right.crossVectors(_up, _forward).normalize();
    _basis.makeBasis(_right, _up, _forward);
    _rotation.setFromRotationMatrix(_basis);
    return {
        position: { x: pose.body.x, y: pose.body.y, z: pose.body.z },
        rotation: { x: _rotation.x, y: _rotation.y, z: _rotation.z, w: _rotation.w },
    };
}
