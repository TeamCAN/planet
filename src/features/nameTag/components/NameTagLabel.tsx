import { Html } from '@react-three/drei';
import { useRef, forwardRef, useImperativeHandle } from 'react';
import * as THREE from 'three';

export interface NameTagLabelHandle {
    /** 부모 useFrame에서 바디 위치가 갱신된 직후 호출 → 항상 같은 프레임에 동기화 */
    setPosition: (x: number, y: number, z: number) => void;
}

interface NameTagLabelProps {
    displayName: string;
    /** 로컬 플레이어이면 true (주황색), 원격이면 false (청록색) */
    isLocal?: boolean;
}

/**
 * 플레이어 머리 위에 표시되는 3D 이름표
 *
 * useFrame을 내부에서 갖지 않음 — 부모 useFrame이 바디 위치를 갱신한 직후
 * ref.setPosition()을 호출하므로 프레임 순서 문제가 원천 차단됨.
 * 60fps / 180fps 등 어떤 주사율에서도 잔상 없이 동작.
 */
export const NameTagLabel = forwardRef<NameTagLabelHandle, NameTagLabelProps>(
    ({ displayName, isLocal = false }, ref) => {
        const groupRef = useRef<THREE.Group>(null);

        useImperativeHandle(ref, () => ({
            setPosition: (x, y, z) => {
                if (!groupRef.current) return;
                // 캡슐 높이(1) + 반지름(0.5) + 여백 → 약 2.2 위
                groupRef.current.position.set(x, y + 2.2, z);
            },
        }), []);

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
);
