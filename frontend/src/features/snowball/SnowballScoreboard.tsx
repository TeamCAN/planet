import { useMemo, type CSSProperties } from "react";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { snowballSettings } from "@/features/snowball/constants";
import { useRemoteSnowballStore } from "@/features/snowball/stores/useRemoteSnowballStore";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { calculateSnowballScore } from "@/features/snowball/score";
import { DEFAULT_PLAYER_COLOR, getPlayerColor } from "@/features/player/playerColor";
import '@/features/ui/styles/snowball-scoreboard.css';

// HUD overlay listing all players (local + remote) ranked by snowball size/score
export default function SnowballScoreboard() {
    const radius = useSnowballStore((state) => state.radius);
    const bonusScore = useSnowballStore((state) => state.bonusScore);
    const remoteSnowballs = useRemoteSnowballStore((state) => state.snowballs);
    const peerId = useNetworkStore((state) => state.playerId);
    const roomId = useNetworkStore((state) => state.roomId);
    const localName = useNameTagStore((state) => state.localName);
    const nameTags = useNameTagStore((state) => state.nameTags);

    // Combine the local player with all known remote players into one ranked list,
    // recomputed only when the underlying data changes
    const rankings = useMemo(() => {
        const players = [
            {
                id: peerId || "local",
                name: localName || "Player",
                radius,
                bonusScore,
                color: roomId && peerId ? getPlayerColor(peerId) : DEFAULT_PLAYER_COLOR,
                isLocal: true,
            },
            ...Object.entries(remoteSnowballs)
                .filter(([ownerPeerId]) => ownerPeerId !== peerId && ownerPeerId !== "local")
                .map(([ownerPeerId, snowball]) => ({
                    id: ownerPeerId,
                    name: nameTags[ownerPeerId]?.displayName ?? `${ownerPeerId.slice(0, 8)}...`,
                    radius: snowball.radius,
                    bonusScore: snowball.bonusScore ?? 0,
                    syncedTotalScore: snowball.totalScore,
                    color: getPlayerColor(ownerPeerId),
                    isLocal: false,
                })),
        ];

        // Score is derived from radius; sort descending so biggest snowball ranks first
        return players
            .map((player) => ({
                ...player,
                score: 'syncedTotalScore' in player && player.syncedTotalScore !== undefined
                    ? player.syncedTotalScore
                    : calculateSnowballScore(player.radius, player.bonusScore),
            }))
            .sort((a, b) => b.score - a.score);
    }, [bonusScore, localName, nameTags, peerId, radius, remoteSnowballs, roomId]);

    // Keep the playfield clear: show the leaders and always preserve the local player's context.
    const visibleRankings = useMemo(() => {
        if (rankings.length <= 5) return rankings.map((player, index) => ({ player, rank: index + 1 }));
        const leaders = rankings.slice(0, 4).map((player, index) => ({ player, rank: index + 1 }));
        const localIndex = rankings.findIndex((player) => player.isLocal);
        if (localIndex >= 4) leaders.push({ player: rankings[localIndex], rank: localIndex + 1 });
        else leaders.push({ player: rankings[4], rank: 5 });
        return leaders;
    }, [rankings]);

    return (
        <section className="snowball-scoreboard" aria-label="눈덩이 순위">
            <header className="snowball-scoreboard__header">
                <h2>순위</h2>
            </header>

            <div className="snowball-scoreboard__list">
                {visibleRankings.map(({ player, rank }) => {
                    // Progress bar fill percentage relative to the maximum allowed snowball radius
                    const progress = Math.min(player.radius / snowballSettings.maxRadius, 1) * 100;

                    return (
                        <div
                            className={`snowball-scoreboard__row${player.isLocal ? ' is-local' : ''}`}
                            key={player.id}
                            style={{ '--player-color': player.color } as CSSProperties}
                        >
                            <div className="snowball-scoreboard__player">
                                <span className="snowball-scoreboard__rank">{rank.toString().padStart(2, '0')}</span>
                                <span
                                    className="snowball-scoreboard__color"
                                    aria-hidden="true"
                                    style={{ backgroundColor: player.color }}
                                />
                                <span className="snowball-scoreboard__name">
                                    {player.name}{player.isLocal ? <small>나</small> : null}
                                </span>
                                <strong>{player.score.toLocaleString()}</strong>
                            </div>
                            <div className="snowball-scoreboard__track">
                                <div
                                    className="snowball-scoreboard__progress"
                                    style={{
                                        width: `${progress}%`,
                                        backgroundColor: player.color,
                                    }}
                                />
                            </div>
                        </div>
                    );
                })}
            </div>

        </section>
    );
}
