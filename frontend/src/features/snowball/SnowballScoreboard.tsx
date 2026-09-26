import { useMemo, type CSSProperties } from "react";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { useRemoteSnowballStore } from "@/features/snowball/stores/useRemoteSnowballStore";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { calculateSnowballScoreValue } from "@/features/snowball/score";
import { DEFAULT_PLAYER_COLOR, getPlayerColor } from "@/features/player/playerColor";
import '@/features/ui/styles/snowball-scoreboard.css';

// HUD overlay listing all players (local + remote) ranked by snowball size/score
export default function SnowballScoreboard() {
    const radius = useSnowballStore((state) => state.radius);
    const score = useSnowballStore((state) => state.score);
    const remoteSnowballs = useRemoteSnowballStore((state) => state.snowballs);
    const peerId = useNetworkStore((state) => state.playerId);
    const roomId = useNetworkStore((state) => state.roomId);
    const playerColors = useNetworkStore((state) => state.playerColors);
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
                score,
                color: roomId && peerId ? getPlayerColor(peerId, playerColors) : DEFAULT_PLAYER_COLOR,
                isLocal: true,
            },
            ...Object.entries(remoteSnowballs)
                .filter(([ownerPeerId]) => ownerPeerId !== peerId && ownerPeerId !== "local")
                .map(([ownerPeerId, snowball]) => ({
                    id: ownerPeerId,
                    name: nameTags[ownerPeerId]?.displayName ?? `${ownerPeerId.slice(0, 8)}...`,
                    radius: snowball.radius,
                    syncedTotalScore: snowball.totalScore,
                    color: getPlayerColor(ownerPeerId, playerColors),
                    isLocal: false,
                })),
        ];

        // 점수를 원본으로 정렬하고 구버전 페이로드만 반지름에서 복원
        return players
            .map((player) => ({
                ...player,
                scoreValue: 'syncedTotalScore' in player && player.syncedTotalScore !== undefined
                    ? player.syncedTotalScore
                    : 'score' in player ? player.score : calculateSnowballScoreValue(player.radius),
            }))
            .sort((a, b) => b.scoreValue - a.scoreValue);
    }, [localName, nameTags, peerId, playerColors, radius, remoteSnowballs, roomId, score]);

    // Keep the playfield clear: show the leaders and always preserve the local player's context.
    const visibleRankings = useMemo(() => {
        if (rankings.length <= 5) return rankings.map((player, index) => ({ player, rank: index + 1 }));
        const leaders = rankings.slice(0, 4).map((player, index) => ({ player, rank: index + 1 }));
        const localIndex = rankings.findIndex((player) => player.isLocal);
        if (localIndex >= 4) leaders.push({ player: rankings[localIndex], rank: localIndex + 1 });
        else leaders.push({ player: rankings[4], rank: 5 });
        return leaders;
    }, [rankings]);

    const leaderScore = rankings[0]?.scoreValue ?? 0;

    return (
        <section className="snowball-scoreboard" aria-label="눈덩이 순위">
            <header className="snowball-scoreboard__header">
                <h2>순위</h2>
            </header>

            <div className="snowball-scoreboard__list">
                {visibleRankings.map(({ player, rank }) => {
                    // Use the leader's score as the full gauge for every player.
                    const progress = leaderScore > 0
                        ? Math.max(0, Math.min(player.scoreValue / leaderScore, 1)) * 100
                        : 100;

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
                                <strong>{Math.round(player.scoreValue).toLocaleString()}</strong>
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
