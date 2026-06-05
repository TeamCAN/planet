import { useContext, useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CapsuleCollider, RapierRigidBody, RigidBody, useRapier } from '@react-three/rapier';
import { useWorld } from 'koota/react';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { Character, CharacterRef } from '@/core/traits/CharacterRef';
import { COLLISION_GROUPS } from '@/global/constants';
import type { ReactNode } from "react";

import { Nametag } from '@/features/ui/components/Nametag';
import { NameTagLabel } from '@/features/nameTag/components/NameTagLabel';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { usePlanetLightBounceShader } from '@/global/hooks/usePlanetLightBounceShader';
import * as THREE from 'three';
import { LevaContext } from '@/global/components/canvas/helpers/LevaContext';

const _targetPos = new THREE.Vector3();


const Player = ({ position = [0, 5, 0], children }: { position?: [number, number, number], children?: ReactNode }) => {
  const kootaWorld = useWorld();
  const { world: rapierWorld } = useRapier();
  const { gl, scene, camera } = useThree();
  const rbRef = useRef<RapierRigidBody>(null!);
  const meshRef = useRef<THREE.Group>(null!);
  const visualRef = useRef<THREE.Group>(null!);

  const localName = useNameTagStore(state => state.localName);
  const leva = useContext(LevaContext);

  // Player mesh에 반사광 shader 적용
  usePlanetLightBounceShader(meshRef, 2.0);

  // RigidBody rotation sync가 interpolate={true}에서 kinematic 바디에 적용 안 되는 문제 우회:
  // 비주얼 그룹의 position/rotation을 useFrame에서 직접 계산해 적용
  // priority>0 useFrame은 R3F 기본 렌더를 비활성화하므로, 마지막에 직접 렌더해야 함
  //
  // 위치는 raw body.translation()이 아닌 ctrl.visualPosition(보간된 RigidBody object의
  // world position)으로 갱신해야 60Hz 강제 스텝 사이에서도 부드럽게 따라옴.
  useFrame(() => {
    if (visualRef.current) {
      kootaWorld.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
        const pos = ctrl.visualPosition;
        visualRef.current!.position.set(pos.x, pos.y, pos.z);

        if (ctrl.planarForward.lengthSq() > 0.001) {
          _targetPos.copy(pos).add(ctrl.planarForward);
          visualRef.current!.up.copy(ctrl.up);
          visualRef.current!.lookAt(_targetPos);
        }
      });
    }

    !leva.postprocessing && gl.render(scene, camera);
  }, 1);

  useEffect(() => {
    if (!rbRef.current || !rapierWorld) return;

    let playerEntity: any = null;

    const setupPlayer = () => {
      try {
        const rawCollider = rbRef.current.collider(0);
        if (!rawCollider) return false;

        const controller = new Character(rapierWorld, rawCollider, rbRef.current);
        controller.visualObject = meshRef.current ?? null;

        playerEntity = kootaWorld.spawn(
          IsPlayer(),
          CharacterRef(controller)
        );
        return true;
      } catch (e) {
        console.error("물리 엔진 초기화 중 오류:", e);
        return false;
      }
    };

    const timeoutId = setTimeout(() => {
      setupPlayer();
    }, 10);

    return () => {
      clearTimeout(timeoutId);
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
      {children}
    </group>
  );
};

export default function PlayerRenderer({ position, children }: { position?: [number, number, number], children?: ReactNode }) {
  return <Player position={position}>{children}</Player>;
}