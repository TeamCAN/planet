import { useEffect, useMemo, useState } from 'react';
import { button, useControls } from 'leva';
import { useWorld } from 'koota/react';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { teleportToPlayer } from '@/features/player/debug/teleportToPlayer';
import { useSceneStore } from '@/scenes/stores/useSceneStore';

export function usePlayerTeleportLeva() {
  const world = useWorld();
  const [teleportStatus, setTeleportStatus] = useState('같은 방의 플레이어를 선택하세요');
  const [signature, setSignature] = useState('{"대상 선택":""}');
  const options = useMemo(() => JSON.parse(signature) as Record<string, string>, [signature]);
  const [, set, get] = useControls('Multiplayer Test', () => ({
    targetPlayer: { label: '순간이동 대상', value: '', options },
    '대상 옆으로 순간이동': button(read => setTeleportStatus(teleportToPlayer(world, read('Multiplayer Test.targetPlayer') as string))),
    teleportStatus: { label: '이동 상태', value: '같은 방의 플레이어를 선택하세요', editable: false },
  }), { collapsed: true, render: read => ['PLANET', 'EMBER_PLANET'].includes(read('Runtime.scene') as string) }, [signature, world]);

  useEffect(() => { set({ teleportStatus }); }, [set, teleportStatus]);

  useEffect(() => {
    const sync = () => {
      const { remotePlayers, remoteHealth } = useRemotePlayerStore.getState();
      const { nameTags } = useNameTagStore.getState();
      const next: Record<string, string> = { '대상 선택': '' };
      for (const id of Object.keys(remotePlayers).sort()) {
        if (id === useNetworkStore.getState().playerId || remotePlayers[id].scene !== useSceneStore.getState().currentScene || remoteHealth[id]?.hp === 0) continue;
        next[`${nameTags[id]?.displayName ?? '플레이어'} (${id.slice(0, 8)})`] = id;
      }
      setSignature(JSON.stringify(next));
      if (!Object.values(next).includes(get('targetPlayer') as string)) set({ targetPlayer: '' });
    };
    sync();
    const stopRemote = useRemotePlayerStore.subscribe(sync), stopNames = useNameTagStore.subscribe(sync);
    const stopScene = useSceneStore.subscribe(sync), stopNetwork = useNetworkStore.subscribe(sync);
    return () => { stopRemote(); stopNames(); stopScene(); stopNetwork(); };
  }, [get, set]);
}
