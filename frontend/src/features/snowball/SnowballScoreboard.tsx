import { useMemo } from "react";
import PlayerScoreboard from "@/features/ui/components/PlayerScoreboard";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { useRemoteSnowballStore } from "@/features/snowball/stores/useRemoteSnowballStore";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { calculateSnowballScoreValue } from "@/features/snowball/score";
import { DEFAULT_PLAYER_COLOR, getPlayerColor } from "@/features/player/playerColor";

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

    return <PlayerScoreboard rankings={rankings} label="눈덩이 순위" />;
}
