import { useEffect, useRef } from 'react';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { usePlayerDeathStore } from '../stores/usePlayerDeathStore';

export function PlayerDeathNetworkBridge() {
  const status = usePlayerDeathStore((state) => state.status);
  const broadcastPlayerLeave = useNetworkStore((state) => state.broadcastPlayerLeave);
  const previousStatusRef = useRef(status);
  const pending = usePlayerDeathStore(state => state.respawnPending);

  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(() => {
      const network = useNetworkStore.getState();
      if (network.connectionState === "connected" && network.roomId) network.requestPlayerRespawn?.();
    }, 500);
    return () => window.clearInterval(timer);
  }, [pending]);

  useEffect(() => {
    if (previousStatusRef.current !== 'dead' && status === 'dead') {
      broadcastPlayerLeave?.();
    }

    previousStatusRef.current = status;
  }, [broadcastPlayerLeave, status]);

  return null;
}
