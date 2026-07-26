import { useEffect, useRef } from 'react';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { usePlayerDeathStore } from '../stores/usePlayerDeathStore';

export function PlayerDeathNetworkBridge() {
  const status = usePlayerDeathStore((state) => state.status);
  const broadcastPlayerLeave = useNetworkStore((state) => state.broadcastPlayerLeave);
  const previousStatusRef = useRef(status);

  useEffect(() => {
    if (previousStatusRef.current !== 'dead' && status === 'dead') {
      broadcastPlayerLeave?.();
    }

    previousStatusRef.current = status;
  }, [broadcastPlayerLeave, status]);

  return null;
}
