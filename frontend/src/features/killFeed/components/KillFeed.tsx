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
                return (
                    <li key={id} className={`kill-feed__row${involvesMe ? ' kill-feed__row--mine' : ''}`}>
                        <Player name={nameOf(killerId)} color={colorOf(killerId)} />
                        <svg className="kill-feed__icon" viewBox="0 0 16 16" aria-label="처치">
                            <circle cx="8" cy="8" r="6" />
                        </svg>
                        <Player name={nameOf(victimId)} color={colorOf(victimId)} />
                    </li>
                );
            })}
        </ol>
    );
}

function Player({ name, color }: { name: string; color: string }) {
    return (
        <span className="kill-feed__player" style={{ '--player-color': color } as CSSProperties}>
            <i className="kill-feed__color" aria-hidden="true" />
            {name}
        </span>
    );
}
