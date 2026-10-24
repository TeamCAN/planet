import { ProjectedLabel } from '@/global/components/ProjectedLabels';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useHitCooldownRemaining } from '@/features/snowball/stores/useHitCooldownStore';

interface NameTagLabelProps {
    displayName: string;
    /** 로컬 플레이어이면 true (주황색), 원격이면 false (청록색) */
    isLocal?: boolean;
    /** 원격 플레이어 id. 주면 공격자별 무적 배지를 함께 그린다. */
    peerId?: string;
}

/**
 * 플레이어 머리 위에 표시되는 3D 이름표
 *
 * priority=1 로 useFrame을 등록하여 플레이어 이동(priority=0)이
 * 완전히 끝난 뒤 위치를 읽음 → 잔상 없음
 */
export function NameTagLabel({displayName, isLocal = false, peerId }: NameTagLabelProps) {


    return (
        <ProjectedLabel distanceFactor={12} style={{ pointerEvents: 'none' }}>
            <div style={{
                 WebkitTextStroke: isLocal
                ? '.5px rgba(255, 140, 0, 0.85)'
                : '.5px rgba(0, 188, 212, 0.85)',
                color: 'white',
                padding: '2px 8px',
                borderRadius: '4px',
                fontSize: '32px',
                fontWeight: 'bold',
                whiteSpace: 'nowrap',
                userSelect: 'none',
                fontFamily: 'sans-serif',
            }}>
                {displayName}
            </div>
            {peerId && <HitCooldownBadges peerId={peerId} />}
          </ProjectedLabel>
    );
}

const COOLDOWN_TICK_MS = 100;

/**
 * 공격자별 무적은 보는 사람마다 사실이 달라서, 이 화면의 로컬 플레이어 기준으로만 그린다.
 *  - 무적(회색): 내가 최근에 맞힌 상대 — 지금 대시해도 안 들어간다
 *  - 보호(주황): 나를 최근에 맞힌 상대 — 이 사람은 지금 나를 못 때린다
 * 모두에게 보이는 "방금 맞았다" 표시는 눈덩이 깜빡임(전역 무적)이 맡는다.
 */
function HitCooldownBadges({ peerId }: { peerId: string }) {
    const localPlayerId = useNetworkStore(state => state.playerId);
    const immuneToMeMs = useHitCooldownRemaining(localPlayerId, peerId, COOLDOWN_TICK_MS);
    const cannotHitMeMs = useHitCooldownRemaining(peerId, localPlayerId, COOLDOWN_TICK_MS);
    if (immuneToMeMs <= 0 && cannotHitMeMs <= 0) return null;

    return (
        <div style={{ display: 'flex', gap: '6px', justifyContent: 'center', marginTop: '2px' }}>
            {immuneToMeMs > 0 && <CooldownBadge label="무적" color="#8d949c" remainingMs={immuneToMeMs} />}
            {cannotHitMeMs > 0 && <CooldownBadge label="보호" color="#ffa726" remainingMs={cannotHitMeMs} />}
        </div>
    );
}

function CooldownBadge({ label, color, remainingMs }: { label: string; color: string; remainingMs: number }) {
    return (
        <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            padding: '2px 8px',
            borderRadius: '999px',
            background: 'rgba(0, 0, 0, 0.45)',
            border: `2px solid ${color}`,
            color,
            fontSize: '20px',
            fontWeight: 'bold',
            fontFamily: 'sans-serif',
            whiteSpace: 'nowrap',
            userSelect: 'none',
        }}>
            <svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true">
                <path d="M8 1 L15 4 V9 C15 13 12 16 8 17 C4 16 1 13 1 9 V4 Z" fill={color} />
            </svg>
            {label} {(remainingMs / 1000).toFixed(1)}s
        </div>
    );
}
