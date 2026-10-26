import type { NetworkTransform } from '@/features/network/types';

export function visibleRemotePeerIds(players: Record<string, NetworkTransform>, scene: string, myPeerId: string) {
  return Object.keys(players).filter(peerId => peerId !== myPeerId && players[peerId].scene === scene);
}
