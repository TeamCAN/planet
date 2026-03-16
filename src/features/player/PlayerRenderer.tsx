import { useEffect, useRef } from 'react';
import { CapsuleCollider, RapierRigidBody, RigidBody, useRapier } from '@react-three/rapier';
import { useWorld } from 'koota/react';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { Character, CharacterRef } from '@/core/traits/CharacterRef';
import { ShadowCaster } from '@/features/shadow/ShadowCaster';
import type { ReactNode } from "react";
import { Nametag } from '@/features/ui/components/Nametag';
import { NameTagLabel } from '@/features/nameTag/components/NameTagLabel';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { usePlanetLightBounceShader } from '@/global/hooks/usePlanetLightBounceShader';
import * as THREE from "three";

const Player = ({ position = [0, 5, 0], nametag, children }: { position?: [number, number, number]; nametag?: string; children?: ReactNode }) => {
  const kootaWorld = useWorld();
  const { world: rapierWorld } = useRapier();
  const rbRef = useRef<RapierRigidBody>(null!);
  const meshRef = useRef<THREE.Group>(null!);

  const localName = useNameTagStore(state => state.localName);

  // Player mesh에 반사광 shader 적용
  usePlanetLightBounceShader(meshRef, 2.0);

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
        colliders={false}
        enabledRotations={[false, false, false]}
      >
        <CapsuleCollider args={[0.5, 0.5]} />
        {/* 내 이름표 (주황색) — positionRef 공유로 완전 동기화 */}
        <group position={[0, 2.2, 0]}>
          <NameTagLabel displayName={localName} isLocal />
        </group>
        <mesh castShadow ref={meshRef}>
          <capsuleGeometry args={[0.5, 1, 16, 32]} />
          <meshStandardMaterial color="orange" />
        </mesh>
      </RigidBody>
      {children}
      <ShadowCaster targetRef={rbRef} />
      {nametag && <Nametag target={rbRef} label={nametag} />}
    </group>
  );
};

export default function PlayerRenderer({ position, children }: { position?: [number, number, number], children?: ReactNode }) {
  return <Player position={position}>{children}</Player>;
}
