import { Html } from '@react-three/drei';

interface NameTagLabelProps {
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
export function NameTagLabel({displayName, isLocal = false }: NameTagLabelProps) {


    return (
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
    );
}
