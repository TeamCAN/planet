import { useMemo } from 'react';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { getPlayerColor } from '@/features/player/playerColor';
import PlayerScoreboard from './PlayerScoreboard';

export default function EmberScoreboard() {
    const kills = useNetworkStore(state => state.playerKills);
    const playerId = useNetworkStore(state => state.playerId);
    const colors = useNetworkStore(state => state.playerColors);
    const localName = useNameTagStore(state => state.localName);
    const nameTags = useNameTagStore(state => state.nameTags);
    const rankings = useMemo(() => Object.entries(kills).map(([id, scoreValue]) => ({
        id, scoreValue, isLocal: id === playerId,
        name: (id === playerId ? localName : nameTags[id]?.displayName) || id.slice(0, 8),
        color: getPlayerColor(id, colors),
    })).sort((a, b) => b.scoreValue - a.scoreValue || a.id.localeCompare(b.id)),
    [kills, playerId, colors, localName, nameTags]);
    return <PlayerScoreboard rankings={rankings} label="플레이어 킬 순위" title="킬 순위" />;
}
