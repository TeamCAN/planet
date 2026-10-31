import { useMemo, type CSSProperties } from 'react';
import '@/features/ui/styles/snowball-scoreboard.css';

export interface RankingPlayer {
    id: string;
    name: string;
    scoreValue: number;
    color: string;
    isLocal: boolean;
}

export default function PlayerScoreboard({ rankings, label, title = '순위' }: {
    rankings: RankingPlayer[];
    label: string;
    title?: string;
}) {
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
        <section className="snowball-scoreboard" aria-label={label}>
            <header className="snowball-scoreboard__header">
                <h2>{title}</h2>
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
                                <span className="snowball-scoreboard__name" title={player.name}>
                                    <span className="snowball-scoreboard__name-text">{player.name}</span>{player.isLocal ? <small>나</small> : null}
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
