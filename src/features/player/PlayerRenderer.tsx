import { useEffect, useRef } from 'react';
import { RapierRigidBody, RigidBody, useRapier } from '@react-three/rapier';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { Character, CharacterRef } from '@/core/traits/CharacterRef';
import { ShadowCaster } from '@/features/shadow/ShadowCaster';
import { NameTagLabel } from '@/features/nameTag/components/NameTagLabel';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';

const Player = ({ position = [0, 5, 0] }: { position?: [number, number, number] }) => {
  const kootaWorld = useWorld();
  const { world: rapierWorld } = useRapier();
  const rbRef = useRef<RapierRigidBody>(null!);
  const localName = useNameTagStore(state => state.localName);

  // 이름표와 공유할 Vector3 ref — priority 0 useFrame에서 매 프레임 갱신
  const positionRef = useRef(new THREE.Vector3());

  useEffect(() => {
    if (!rbRef.current || !rapierWorld) return;

    let playerEntity: any = null;

    const setupPlayer = () => {
      try {
        const rawCollider = rbRef.current.collider(0);
        if (!rawCollider) return false;

        const controller = new Character(rapierWorld, rawCollider, rbRef.current);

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

  // priority 0: 물리 시뮬레이션 직후 positionRef 동기화
  // NameTagLabel(priority 1)이 반드시 이 뒤에 실행됨
  useFrame(() => {
    if (!rbRef.current) return;
    const t = rbRef.current.translation();
    positionRef.current.set(t.x, t.y, t.z);
  }, 0);

  return (
    <group>
      <RigidBody
        ref={rbRef}
        type="kinematicPosition"
        position={position}
        colliders="cuboid"
        enabledRotations={[false, false, false]}
      >
        <mesh castShadow>
          <capsuleGeometry args={[0.5, 1, 16, 32]} />
          <meshStandardMaterial color="orange" />
        </mesh>
      </RigidBody>

      {/* 내 이름표 (주황색) — positionRef 공유로 완전 동기화 */}
      <NameTagLabel positionRef={positionRef} displayName={localName} isLocal />

      <ShadowCaster targetRef={rbRef} />
    </group>
  );
};

export default function PlayerRenderer({ position }: { position?: [number, number, number] }) {
  return <Player position={position} />;
}
