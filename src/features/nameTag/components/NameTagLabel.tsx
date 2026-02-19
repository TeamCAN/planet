import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import type { RapierRigidBody } from '@react-three/rapier';

interface NameTagLabelProps {
    targetRef: React.RefObject<RapierRigidBody>;
    displayName: string;
    /** 로컬 플레이어이면 true (주황색), 원격이면 false (청록색) */
    isLocal?: boolean;
}

// 캡슐 위쪽에 표시되는 3D 이름표
// targetRef의 RigidBody 위치를 매 프레임 추적하여 따라다님
export function NameTagLabel({ targetRef, displayName, isLocal = false }: NameTagLabelProps) {
    const groupRef = useRef<THREE.Group>(null);

    useFrame(() => {
        if (!targetRef.current || !groupRef.current) return;
        const pos = targetRef.current.translation();
        // 캡슐 높이(1) + 반지름(0.5) + 여백 → 약 2.2 위
        groupRef.current.position.set(pos.x, pos.y + 2.2, pos.z);
    });

    return (
        <group ref={groupRef}>
            <Html
                center
                distanceFactor={12}
                style={{ pointerEvents: 'none' }}
            >
                <div style={{
                    background: isLocal
                        ? 'rgba(255, 140, 0, 0.85)'
                        : 'rgba(0, 188, 212, 0.85)',
                    color: 'white',
                    padding: '2px 8px',
                    borderRadius: '4px',
                    fontSize: '13px',
                    fontWeight: 'bold',
                    whiteSpace: 'nowrap',
                    userSelect: 'none',
                    textShadow: '0 1px 2px rgba(0,0,0,0.6)',
                    fontFamily: 'sans-serif',
                }}>
                    {displayName}
                </div>
            </Html>
        </group>
    );
}
