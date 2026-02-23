import { useEffect, useRef } from 'react';
import { RapierRigidBody, RigidBody, useRapier } from '@react-three/rapier';
import { useWorld } from 'koota/react';
import { useFrame } from '@react-three/fiber';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { Character, CharacterRef } from '@/core/traits/CharacterRef';
import { ShadowCaster } from '@/features/shadow/ShadowCaster';
import { Nametag } from '@/features/ui/components/Nametag';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { NameTagLabel } from '@/features/nameTag/components/NameTagLabel';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';

const Player = ({ position = [0, 5, 0], nametag }: { position?: [number, number, number]; nametag?: string }) => {
  const kootaWorld = useWorld();
  const { world: rapierWorld } = useRapier();
  const rbRef = useRef<RapierRigidBody>(null!);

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

  return (
    <group>
      <RigidBody
        ref={rbRef}
        type="kinematicPosition"
        position={position}
        colliders="cuboid"
        enabledRotations={[false, false, false]}
      >
        {/* 내 이름표 (주황색) — positionRef 공유로 완전 동기화 */}
        <group position={[0, 2.2, 0]}>
          <NameTagLabel displayName={localName} isLocal />
        </group>

        <mesh castShadow>
          <capsuleGeometry args={[0.5, 1, 16, 32]} />
          <meshStandardMaterial color="orange" />
        </mesh>
      </RigidBody>


      <ShadowCaster targetRef={rbRef} />
      {nametag && <Nametag target={rbRef} label={nametag} />}
    </group>
  );
};

export default function PlayerRenderer({ position }: { position?: [number, number, number] }) {
  return <Player position={position} />;
}
