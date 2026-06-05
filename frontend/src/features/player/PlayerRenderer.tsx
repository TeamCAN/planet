import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CapsuleCollider, RapierRigidBody, RigidBody, useRapier } from '@react-three/rapier';
import { useWorld } from 'koota/react';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { Character, CharacterRef } from '@/core/traits/CharacterRef';
import { COLLISION_GROUPS } from '@/global/constants';
import { ShadowCaster } from '@/features/shadow/ShadowCaster';
import type { ReactNode } from "react";

import { NameTagLabel } from '@/features/nameTag/components/NameTagLabel';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { usePlanetLightBounceShader } from '@/global/hooks/usePlanetLightBounceShader';
import { resetBasicCameraState } from '@/core/systems/updateBasicCameraPosition';
import * as THREE from 'three';

const _targetPos = new THREE.Vector3();
const PLAYER_SETUP_MAX_ATTEMPTS = 120;


const Player = ({ position = [0, 5, 0], children }: { position?: [number, number, number], children?: ReactNode }) => {
  const kootaWorld = useWorld();
  const { world: rapierWorld } = useRapier();
  const rbRef = useRef<RapierRigidBody>(null!);
  const meshRef = useRef<THREE.Group>(null!);
  const visualRef = useRef<THREE.Group>(null!);

  const localName = useNameTagStore(state => state.localName);

  // Player mesh에 반사광 shader 적용
  usePlanetLightBounceShader(meshRef, 2.0);

  // RigidBody rotation sync가 interpolate={true}에서 kinematic 바디에 적용 안 되는 문제 우회:
  // 비주얼 그룹의 position/rotation을 useFrame에서 직접 계산해 적용
  useFrame(() => {
    if (!visualRef.current) return;

    kootaWorld.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
      const pos = ctrl.position;
      visualRef.current!.position.set(pos.x, pos.y, pos.z);

      if (ctrl.planarForward.lengthSq() > 0.001) {
        _targetPos.copy(pos).add(ctrl.planarForward);
        visualRef.current!.up.copy(ctrl.up);
        visualRef.current!.lookAt(_targetPos);
      }
    });
  }, 1);

  useEffect(() => {
    if (!rbRef.current || !rapierWorld) return;

    let playerEntity: any = null;
    let disposed = false;
    let setupFrameId = 0;
    let setupAttempts = 0;

    const setupPlayer = () => {
      try {
        if (disposed || playerEntity) return true;
        const rawCollider = rbRef.current.collider(0);
        if (!rawCollider) return false;

        const controller = new Character(rapierWorld, rawCollider, rbRef.current);

        playerEntity = kootaWorld.spawn(
          IsPlayer(),
          CharacterRef(controller)
        );
        resetBasicCameraState();
        return true;
      } catch (e) {
        console.error("물리 엔진 초기화 중 오류:", e);
        return false;
      }
    };

    const retrySetupPlayer = () => {
      if (setupPlayer()) return;

      setupAttempts += 1;
      if (setupAttempts >= PLAYER_SETUP_MAX_ATTEMPTS) {
        console.error('[PlayerRenderer] Player collider was not ready; camera/player ECS setup was skipped.');
        return;
      }

      setupFrameId = requestAnimationFrame(retrySetupPlayer);
    };

    setupFrameId = requestAnimationFrame(retrySetupPlayer);

    return () => {
      disposed = true;
      cancelAnimationFrame(setupFrameId);
      if (playerEntity) playerEntity.destroy();
    };
  }, [kootaWorld, rapierWorld]);

  return (
    <group>
      <RigidBody
        ref={rbRef}
        type="kinematicPosition"
        position={position}
        colliders={false}
      >
        {/* userData: RemoteSnowballRenderer 충돌 핸들러에서 로컬 플레이어를 식별할 때 사용 */}
        <CapsuleCollider args={[0.5, 0.5]} collisionGroups={COLLISION_GROUPS.PLAYER} />
        {/* 내 이름표 (주황색) — positionRef 공유로 완전 동기화 */}
        <group ref={visualRef} position={[0, 2.2, 0]}>
          <NameTagLabel displayName={localName} isLocal />
        </group>
        <mesh castShadow ref={meshRef}>
          <capsuleGeometry args={[0.5, 1, 16, 32]} />
          <meshStandardMaterial color="orange" />
        </mesh>
      </RigidBody>
      <ShadowCaster targetRef={rbRef} />
      {children}
    </group>
  );
};

export default function PlayerRenderer({ position, children }: { position?: [number, number, number], children?: ReactNode }) {
  return <Player position={position}>{children}</Player>;
}
