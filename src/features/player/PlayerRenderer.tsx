import { useEffect, useRef } from 'react';
import { RapierRigidBody, RigidBody, useRapier } from '@react-three/rapier';
import { useWorld } from 'koota/react';
import { useFrame } from '@react-three/fiber';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { Character, CharacterRef } from '@/core/traits/CharacterRef';
import { ShadowCaster } from '@/features/shadow/ShadowCaster';
import { Nametag } from '@/features/ui/components/Nametag';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';

const Player = ({ position = [0, 5, 0], nametag }: { position?: [number, number, number]; nametag?: string }) => {
  const kootaWorld = useWorld();
  const { world: rapierWorld } = useRapier();
  const rbRef = useRef<RapierRigidBody>(null!);
  const setPosition = usePlayerStatsStore((state) => state.setPosition);

  // 플레이어 이동 로직이 아님. controller(Character.move)가 이동을 처리한 결과를
  // RigidBody에서 읽어 zustand에 저장하는 읽기 전용 동기화.
  // Minimap, PositionDisplay 등 UI가 이 position을 참조함.
  useFrame(() => {
    if (rbRef.current) {
      const pos = rbRef.current.translation();
      setPosition([pos.x, pos.y, pos.z]);
    }
  });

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

export default function PlayerRenderer({ position, nametag }: { position?: [number, number, number]; nametag?: string }) {
  return <Player position={position} nametag={nametag} />;
}