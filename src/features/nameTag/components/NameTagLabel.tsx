import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { RefObject } from 'react';
import * as THREE from 'three';

interface NameTagLabelProps {
    /** 부모가 매 프레임 갱신하는 THREE.Vector3 ref를 그대로 전달
     *  RigidBody를 거치지 않으므로 플레이어 이동과 완전히 동기화됨 */
    positionRef: RefObject<THREE.Vector3>;
    displayName: string;
    /** 로컬 플레이어이면 true (주황색), 원격이면 false (청록색) */
    isLocal?: boolean;
}

/**
 * 플레이어 머리 위에 표시되는 3D 이름표
 *
 * priority=1 로 useFrame을 등록하여 플레이어 이동(priority=0)이
 * 완전히 끝난 뒤 위치를 읽음 → 잔상 없음
 */
export function NameTagLabel({ positionRef, displayName, isLocal = false }: NameTagLabelProps) {
    const groupRef = useRef<THREE.Group>(null);

    // priority 파라미터 없음 — 부모(PlayerRenderer/RemotePlayerRenderer)의
    // useFrame이 먼저 등록되므로 마운트 순서상 자연스럽게 이후에 실행됨
    useFrame(() => {
        if (!positionRef.current || !groupRef.current) return;
        const p = positionRef.current;
        // 캡슐 높이(1) + 반지름(0.5) + 여백 → 약 2.2 위
        groupRef.current.position.set(p.x, p.y + 2.2, p.z);
    });

    return (
        <group ref={groupRef}>
            <Html center distanceFactor={12} style={{ pointerEvents: 'none' }} zIndexRange={[10, 0]}>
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
