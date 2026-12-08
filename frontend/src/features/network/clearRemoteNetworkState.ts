import { useNetworkStore } from './stores/useNetworkStore';
import { useChatStore } from '@/features/social/chat/stores/useChatStore';
import { useItemEffectStore } from '@/features/items/stores/useItemEffectStore';
import { clearSlimeFragments } from "@/features/enemy/slimeFragmentEvents";
import { useProgressionStore } from '@/features/progression/useProgressionStore';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { useDamageFeedbackStore } from '@/features/player/damage/useDamageFeedbackStore';
import { clearSkillEffects } from '@/features/progression/skillEffectQueue';
import { usePlayerDeathStore } from "@/features/player/death/stores/usePlayerDeathStore";
import { useSpawnProtectionStore } from "@/features/spawn/stores/useSpawnProtectionStore";
import { clearEnemyProjectiles } from "@/features/enemy/enemyProjectileFeed";
import { pendingHits } from "@/features/weapon/pendingHits";
import { resetServerSnapshots } from "./networkEventQueue";
import { useEnemySpawnStore } from "@/features/enemy/stores/useEnemySpawnStore";
import { useItemSpawnStore } from "@/features/items/stores/useItemSpawnStore";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";
import {
    remoteInterpolatedPositions,
    remoteInterpolatedRotations,
    remoteNetworkSnowballs,
    remoteNetworkTransforms,
} from "@/features/player/remotePlayerRegistry";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { useRemoteSnowballStore } from "@/features/snowball/stores/useRemoteSnowballStore";
import { useHitCooldownStore } from "@/features/snowball/stores/useHitCooldownStore";
import { useCrackStackStore } from "@/features/snowball/stores/useCrackStackStore";
import { useKillFeedStore } from "@/features/killFeed/stores/useKillFeedStore";
import { useSnowImpactHillStore } from "@/features/planet/snow";
import { useBrokenObstacleStore } from "@/features/planet/objects/stores/useBrokenObstacleStore";
import { useGrenadeFxStore } from "@/features/effects/explosion/useGrenadeFxStore";
import { useGrenadeStore } from "@/features/weapon/stores/useGrenadeStore";
import { useWeaponFxStore } from "@/features/weapon/stores/useWeaponFxStore";
import {
    clearPendingEnemyServerState,
    clearPendingItemServerState,
    pendingGrenadeExplosions,
    pendingGrenadeThrows,
    pendingItemPickupResultEvents,
    pendingNameTags,
    pendingPeerRemovals,
    pendingPlayerDamages,
    pendingRemoteSnowballs,
    pendingRemoteTransforms,
    pendingWeaponFires,
} from "@/features/network/networkEventQueue";

// 원격 피어 관련 상태(플레이어, 눈덩이, 네임태그, 보간 캐시, 대기중인 제거 큐)를 모두 초기화한다.
// 방을 나가거나 연결이 끊길 때 잔여 원격 상태가 남지 않도록 호출된다.
export const clearRemoteNetworkState = () => {
    useNetworkStore.setState({ playerKills: {} });
    useChatStore.getState().clearMessages();
    useItemEffectStore.getState().reset();
    useProgressionStore.getState().reset();
    usePlayerStatsStore.setState({ serverHealthRevision: -1 });
    useDamageFeedbackStore.getState().clear();
    clearSkillEffects();
    usePlayerDeathStore.setState({ respawnPending: false });
    useHitCooldownStore.getState().reset();
    useCrackStackStore.getState().reset();
    useKillFeedStore.getState().reset();
    useSpawnProtectionStore.getState().clear();
    clearEnemyProjectiles();
    clearSlimeFragments();
    pendingHits.clear(); resetServerSnapshots();
    const { remotePlayers, removeRemotePlayer } = useRemotePlayerStore.getState();
    Object.keys(remotePlayers).forEach(removeRemotePlayer);
    useRemotePlayerStore.getState().clearRemoteHealth();

    const { snowballs, removeSnowball } = useRemoteSnowballStore.getState();
    Object.keys(snowballs).forEach(removeSnowball);

    const { nameTags, removeNameTag } = useNameTagStore.getState();
    Object.keys(nameTags).forEach(removeNameTag);

    useSnowImpactHillStore.getState().clear();
    useBrokenObstacleStore.getState().reset();
    useEnemySpawnStore.getState().reset();
    useItemSpawnStore.getState().reset();

    remoteInterpolatedPositions.clear();
    remoteInterpolatedRotations.clear();
    remoteNetworkTransforms.clear();
    remoteNetworkSnowballs.clear();
    pendingRemoteTransforms.clear();
    pendingRemoteSnowballs.clear();
    pendingWeaponFires.length = 0;
    clearPendingEnemyServerState();
    clearPendingItemServerState();
    pendingItemPickupResultEvents.length = 0;
    pendingGrenadeThrows.length = 0;
    pendingGrenadeExplosions.length = 0;
    pendingNameTags.clear();
    pendingPeerRemovals.clear();
    pendingPlayerDamages.length = 0;
    useWeaponFxStore.getState().clear();
    useGrenadeStore.getState().clear();
    useGrenadeFxStore.getState().clear();
};
