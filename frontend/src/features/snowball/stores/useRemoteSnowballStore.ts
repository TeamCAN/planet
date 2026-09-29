import { create } from 'zustand';
import type { SnowballSyncPayload } from '@/features/network/types';
import { snowballSettings } from '../constants';
import { remoteNetworkSnowballs } from '@/features/player/remotePlayerRegistry';

// ownerPeerId를 키로 사용 (1플레이어 = 1눈덩이)
type RemoteSnowballs = Record<string, SnowballSyncPayload>;
const invulnerabilityExpiresAt = new Map<string, number>();
const invulnerabilityTimers = new Map<string, ReturnType<typeof setTimeout>>();
const expiredInvulnerability = new Set<string>();

const clearInvulnerabilityTimer = (peerId: string) => {
    const timer = invulnerabilityTimers.get(peerId);
    if (timer) clearTimeout(timer);
    invulnerabilityTimers.delete(peerId);
};

const expireRemoteInvulnerability = (peerId: string) => {
    const expiresAt = invulnerabilityExpiresAt.get(peerId);
    if (!expiresAt || Date.now() < expiresAt) return;
    invulnerabilityExpiresAt.delete(peerId);
    clearInvulnerabilityTimer(peerId);
    expiredInvulnerability.add(peerId);
    const current = useRemoteSnowballStore.getState().snowballs[peerId];
    if (!current?.isInvulnerable) return;
    const next = { ...current, isInvulnerable: false };
    remoteNetworkSnowballs.set(peerId, next);
    useRemoteSnowballStore.setState(state => ({ snowballs: { ...state.snowballs, [peerId]: next } }));
};

let visibilityListenerInstalled = false;
const handleVisibilityChange = () => {
    if (!document.hidden) for (const peerId of invulnerabilityExpiresAt.keys()) expireRemoteInvulnerability(peerId);
};

const normalizeInvulnerability = (payload: SnowballSyncPayload): SnowballSyncPayload => {
    const peerId = payload.ownerPeerId;
    if (!payload.isInvulnerable) {
        invulnerabilityExpiresAt.delete(peerId);
        expiredInvulnerability.delete(peerId);
        clearInvulnerabilityTimer(peerId);
        return payload;
    }
    if (expiredInvulnerability.has(peerId)) return { ...payload, isInvulnerable: false };
    if (!invulnerabilityExpiresAt.has(peerId)) {
        if (!visibilityListenerInstalled && typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', handleVisibilityChange);
            visibilityListenerInstalled = true;
        }
        invulnerabilityExpiresAt.set(peerId, Date.now() + snowballSettings.invulnerabilityDuration * 1000);
        invulnerabilityTimers.set(peerId, setTimeout(() => expireRemoteInvulnerability(peerId),
            snowballSettings.invulnerabilityDuration * 1000));
    }
    expireRemoteInvulnerability(peerId);
    return expiredInvulnerability.has(peerId) ? { ...payload, isInvulnerable: false } : payload;
};

// Shallow equality check to avoid triggering re-renders when position hasn't changed
const sameVec3 = (
    a?: { x: number; y: number; z: number },
    b?: { x: number; y: number; z: number },
) => (
    a?.x === b?.x &&
    a?.y === b?.y &&
    a?.z === b?.z
);

// Shallow equality check to avoid triggering re-renders when rotation hasn't changed
const sameQuat = (
    a?: { x: number; y: number; z: number; w: number },
    b?: { x: number; y: number; z: number; w: number },
) => (
    a?.x === b?.x &&
    a?.y === b?.y &&
    a?.z === b?.z &&
    a?.w === b?.w
);

interface RemoteSnowballStore {
    snowballs: RemoteSnowballs;
    updateSnowball: (payload: SnowballSyncPayload) => void;
    updateSnowballs: (payloads: ReadonlyMap<string, SnowballSyncPayload>) => void;
    removeSnowball: (ownerPeerId: string) => void;
}

const sameSnowball = (prev: SnowballSyncPayload | undefined, payload: SnowballSyncPayload) => (
    prev?.snowballId === payload.snowballId &&
    prev.ownerPeerId === payload.ownerPeerId &&
    prev.radius === payload.radius &&
    prev.totalScore === payload.totalScore &&
    prev.isAirborne === payload.isAirborne &&
    prev.isInvulnerable === payload.isInvulnerable &&
    sameVec3(prev.position, payload.position) &&
    sameQuat(prev.rotation, payload.rotation)
);

// Store holding remote (other players') snowball sync payloads received over the network
export const useRemoteSnowballStore = create<RemoteSnowballStore>((set) => ({
    snowballs: {},

    // Applies an incoming network payload; bails out early (returns same state) if
    // nothing actually changed, to avoid unnecessary re-renders of consumers
    updateSnowball: (incoming) =>
        set((state) => {
            const payload = normalizeInvulnerability(incoming);
            const prev = state.snowballs[payload.ownerPeerId];
            if (sameSnowball(prev, payload)) {
                return state;
            }

            return {
                snowballs: { ...state.snowballs, [payload.ownerPeerId]: payload },
            };
        }),

    updateSnowballs: (payloads) =>
        set((state) => {
            let next = state.snowballs;
            payloads.forEach((incoming) => {
                const payload = normalizeInvulnerability(incoming);
                if (sameSnowball(next[payload.ownerPeerId], payload)) return;
                if (next === state.snowballs) next = { ...state.snowballs };
                next[payload.ownerPeerId] = payload;
            });
            return next === state.snowballs ? state : { snowballs: next };
        }),

    // Drops a peer's snowball entry, e.g. when that peer disconnects
    removeSnowball: (ownerPeerId) => {
        invulnerabilityExpiresAt.delete(ownerPeerId);
        expiredInvulnerability.delete(ownerPeerId);
        clearInvulnerabilityTimer(ownerPeerId);
        set((state) => {
            const { [ownerPeerId]: _, ...rest } = state.snowballs;
            return { snowballs: rest };
        });
    },
}));
