import type { CSSProperties } from 'react';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { DEFAULT_PLAYER_COLOR, getPlayerColor } from '@/features/player/playerColor';
import { KILL_FEED_ENTRY_MS, useKillFeedStore } from '../stores/useKillFeedStore';
import '@/features/ui/styles/kill-feed.css';

// 좌상단 킬 로그. 우상단 순위표와 짝을 이루도록 같은 톤으로 그린다.
export default function KillFeed() {
    const entries = useKillFeedStore((state) => state.entries);
    const localPlayerId = useNetworkStore((state) => state.playerId);
    const playerColors = useNetworkStore((state) => state.playerColors);
    const localName = useNameTagStore((state) => state.localName);
    const nameTags = useNameTagStore((state) => state.nameTags);

    if (entries.length === 0) return null;

    const nameOf = (id: string) => (id === localPlayerId ? localName : nameTags[id]?.displayName) || id.slice(0, 8);
    const colorOf = (id: string) => (id ? getPlayerColor(id, playerColors) : DEFAULT_PLAYER_COLOR);

    return (
        <ol className="kill-feed" aria-label="킬 로그" style={{ '--kill-feed-life': `${KILL_FEED_ENTRY_MS}ms` } as CSSProperties}>
            {entries.map(({ id, killerId, victimId }) => {
                const involvesMe = killerId === localPlayerId || victimId === localPlayerId;
                const killerName = nameOf(killerId);
                const victimName = nameOf(victimId);
                return (
                    <li key={id} className={`kill-feed__row${involvesMe ? ' kill-feed__row--mine' : ''}`}
                        aria-label={`${killerName}님이 ${victimName}님을 처치`}>
                        <Player name={killerName} color={colorOf(killerId)} />
                        <span className="kill-feed__action" aria-hidden="true">
                            <svg className="kill-feed__icon" viewBox="0 0 16 16">
                                <path d="M2 8h12M9 3l5 5-5 5" />
                            </svg>
                            처치
                        </span>
                        <Player name={victimName} color={colorOf(victimId)} />
                    </li>
                );
            })}
        </ol>
    );
}

function Player({ name, color }: { name: string; color: string }) {
    return (
        <span className="kill-feed__player" title={name} style={{ '--player-color': color } as CSSProperties}>
            <i className="kill-feed__color" aria-hidden="true" />
            <span className="kill-feed__name">{name}</span>
        </span>
    );
}
