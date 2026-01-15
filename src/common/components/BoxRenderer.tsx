import { useRef, useEffect } from 'react';
import * as THREE from 'three';
import { usePhysicsRegistry } from '@/common/stores/usePhysicsRegistry';
import { useMeshRegistry } from '@/common/stores/useMeshRegistry';
import { PhysicsBody } from '@/common/traits/PhysicsBody';
import { GravityScale } from '@/common/traits/GravityScale';
import { useWorld } from 'koota/react';
import useRapier from '@/common/hooks/physics/useRapier';

const PhysicsBox = ({ position = [0, 5, 0] }: { position?: [number, number, number] }) => {
    const world = useWorld();
    const { rapier, world: rapierWorld } = useRapier();

    const meshRef = useRef<THREE.Mesh>(null!);
    
    // 스토어 액션 가져오기
    const registerBody = usePhysicsRegistry(s => s.registerBody);
    const unregisterBody = usePhysicsRegistry(s => s.unregisterBody);
    const registerMesh = useMeshRegistry(s => s.registerMesh);
    const unregisterMesh = useMeshRegistry(s => s.unregisterMesh);

    useEffect(() => {
        if (!meshRef.current) return;

        // 1. Koota 엔티티 생성
        const entity = world.spawn(PhysicsBody, GravityScale({ multiplier: 1.0 }));
        const id = entity.id();

        // 2. Rapier RigidBody 생성
        const rbDesc = rapier.RigidBodyDesc.dynamic().setTranslation(...position);
        const rb = rapierWorld.createRigidBody(rbDesc);
        
        // 3. Collider 생성 (상자 모양)
        const clDesc = rapier.ColliderDesc.cuboid(0.5, 0.5, 0.5);
        rapierWorld.createCollider(clDesc, rb);

        // 4. 각각의 Registry에 등록 (이게 연결 고리입니다)
        registerBody(id, rb);
        registerMesh(id, meshRef.current);

        return () => {
            unregisterBody(id);
            unregisterMesh(id);
            entity.destroy();
            rapierWorld.removeRigidBody(rb);
        };
    }, []);

    return (
        <mesh ref={meshRef}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color="orange" />
        </mesh>
    );
};

export default function BoxRenderer() {
  return <PhysicsBox />;
}