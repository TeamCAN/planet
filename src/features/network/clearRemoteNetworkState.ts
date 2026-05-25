import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";
import { remoteInterpolatedPositions, remoteInterpolatedRotations } from "@/features/player/remotePlayerRegistry";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { useRemoteSnowballStore } from "@/features/snowball/stores/useRemoteSnowballStore";
import { pendingPeerRemovals } from "@/features/network/networkEventQueue";

export const clearRemoteNetworkState = () => {
    const { remotePlayers, removeRemotePlayer } = useRemotePlayerStore.getState();
    Object.keys(remotePlayers).forEach(removeRemotePlayer);

    const { snowballs, removeSnowball } = useRemoteSnowballStore.getState();
    Object.keys(snowballs).forEach(removeSnowball);

    const { nameTags, removeNameTag } = useNameTagStore.getState();
    Object.keys(nameTags).forEach(removeNameTag);

    remoteInterpolatedPositions.clear();
    remoteInterpolatedRotations.clear();
    pendingPeerRemovals.clear();
};
