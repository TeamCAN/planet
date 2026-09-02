import { useMemo } from "react";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { snowballSettings } from "@/features/snowball/constants";
import { useRemoteSnowballStore } from "@/features/snowball/stores/useRemoteSnowballStore";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { calculateSnowballScore } from "@/features/snowball/score";
import '@/features/ui/styles/snowball-scoreboard.css';

// HUD overlay listing all players (local + remote) ranked by snowball size/score
export default function SnowballScoreboard() {
    const radius = useSnowballStore((state) => state.radius);
    const bonusScore = useSnowballStore((state) => state.bonusScore);
    const remoteSnowballs = useRemoteSnowballStore((state) => state.snowballs);
    const peerId = useNetworkStore((state) => state.playerId);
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
    }, [bonusScore, localName, nameTags, peerId, radius, remoteSnowballs]);

    return (
        <div
            className="snowball-scoreboard"
            style={{
                position: "fixed",
                bottom: 20,
                left: 20,
                zIndex: 1000,
                minWidth: 240,
                padding: "12px 14px",
                border: "1px solid rgba(255,255,255,0.32)",
                borderRadius: 8,
                background: "rgba(11, 18, 26, 0.78)",
                boxShadow: "0 8px 24px rgba(0,0,0,0.24)",
                color: "#f8fbff",
                fontFamily: "Arial, sans-serif",
                pointerEvents: "none",
            }}
        >
            <div
                style={{
                    fontSize: 12,
                    lineHeight: 1,
                    color: "#a9c6df",
                    marginBottom: 10,
                }}
            >
                Snowball Ranking
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {rankings.map((player, index) => {
                    // Progress bar fill percentage relative to the maximum allowed snowball radius
                    const progress = Math.min(player.radius / snowballSettings.maxRadius, 1) * 100;

                    return (
                        <div key={player.id}>
                            <div
                                style={{
                                    display: "grid",
                                    gridTemplateColumns: "24px minmax(0, 1fr) auto",
                                    alignItems: "baseline",
                                    gap: 8,
                                    marginBottom: 5,
                                }}
                            >
                                <span style={{ fontSize: 12, color: "#a9c6df" }}>#{index + 1}</span>
                                <span
                                    style={{
                                        minWidth: 0,
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                        whiteSpace: "nowrap",
                                        color: player.isLocal ? "#ffffff" : "#d7e9f6",
                                        fontSize: 13,
                                        fontWeight: player.isLocal ? 700 : 500,
                                    }}
                                >
                                    {player.name}{player.isLocal ? " (You)" : ""}
                                </span>
                                <strong style={{ fontSize: 18, lineHeight: 1 }}>{player.score}</strong>
                            </div>
                            <div
                                style={{
                                    height: 5,
                                    overflow: "hidden",
                                    borderRadius: 3,
                                    background: "rgba(255,255,255,0.18)",
                                }}
                            >
                                <div
                                    style={{
                                        width: `${progress}%`,
                                        height: "100%",
                                        borderRadius: 3,
                                        background: player.isLocal ? "#7fd7ff" : "#9be58a",
                                    }}
                                />
                            </div>
                        </div>
                    );
                })}
            </div>

            <div
                style={{
                    marginTop: 10,
                    fontSize: 11,
                    color: "#8fb0c9",
                }}
            >
                {rankings.length} player{rankings.length === 1 ? "" : "s"}
            </div>
        </div>
    );
}
