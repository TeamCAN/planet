import { useEffect, useRef } from 'react';
import { RapierRigidBody, RigidBody, useRapier } from '@react-three/rapier';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { Character, CharacterRef } from '@/core/traits/CharacterRef';
import { ShadowCaster } from '@/features/shadow/ShadowCaster';
import { NameTagLabel } from '@/features/nameTag/components/NameTagLabel';
import type { NameTagLabelHandle } from '@/features/nameTag/components/NameTagLabel';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';

const Player = ({ position = [0, 5, 0] }: { position?: [number, number, number] }) => {
  const kootaWorld = useWorld();
  const { world: rapierWorld } = useRapier();
  const rbRef = useRef<RapierRigidBody>(null!);
  const nameTagRef = useRef<NameTagLabelHandle>(null);
  const localName = useNameTagStore(state => state.localName);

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

  // 바디 위치 갱신 직후 같은 프레임에서 이름표 위치도 동시에 갱신
  // → 어떤 주사율에서도 바디와 이름표 사이에 1프레임 오프셋 없음
  useFrame(() => {
    if (!rbRef.current) return;
    const t = rbRef.current.translation();
    nameTagRef.current?.setPosition(t.x, t.y, t.z);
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

      <NameTagLabel ref={nameTagRef} displayName={localName} isLocal />

      <ShadowCaster targetRef={rbRef} />
    </group>
  );
};

export default function PlayerRenderer({ position }: { position?: [number, number, number] }) {
  return <Player position={position} />;
}
