import { useEffect, useMemo } from 'react';
import { button, useControls } from 'leva';
import { Quaternion, Vector3 } from 'three';
import { SessionBotsWorkerClient } from '@/features/network/debug/SessionBotsWorkerClient';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { planEmberSpawn, planSnowRespawn } from '@/features/spawn/playerSpawn';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { useDevelopmentMode } from '@/features/ui/hooks/useDevelopmentMode';
import { socketUrl } from '@/global/utils/backendOrigin';

export function useSessionBotsLeva() {
  const developmentMode = useDevelopmentMode();
  const roomId = useNetworkStore(state => state.roomId);
  const connectionState = useNetworkStore(state => state.connectionState);
  const planet = useSceneStore(state => state.currentScene);
  const bots = useMemo(() => new SessionBotsWorkerClient({
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    url: socketUrl,
    currentSession: () => {
      const network = useNetworkStore.getState();
      const planet = useSceneStore.getState().currentScene;
      return network.connectionState === 'connected' && network.roomId && network.initialSyncRoomId === network.roomId
        && network.roomPlanet === planet ? { roomId: network.roomId, planet } : null;
    },
    planPose: planet => {
      const planned = planet === 'EMBER_PLANET' ? planEmberSpawn({}, false) : planSnowRespawn({}, false);
      const position = new Vector3(...planned.position);
      const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), position.clone().normalize());
      return { scene: planet, position: { x: position.x, y: position.y, z: position.z },
        rotation: { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w }, isProne: false, bodyScale: 1 };
    },
  }), []);
  const [, set] = useControls('Multiplayer Test', () => ({
    botCount: { label: '소환 수', value: 19, min: 1, max: 19, step: 1 },
    botRoomPassword: { label: '비공개 방 비밀번호', value: '' },
    '봇 랜덤 소환': button(read => {
      if (developmentMode) void bots.spawn(read('Multiplayer Test.botCount') as number, read('Multiplayer Test.botRoomPassword') as string);
    }),
    '소환한 봇 모두 제거': button(() => { void bots.stop(); }),
    connectedBots: { label: '소환한 봇', value: 0, editable: false },
    botStatus: { label: '봇 상태', value: bots.state.message, editable: false },
  }), { collapsed: true, render: read => ['PLANET', 'EMBER_PLANET'].includes(read('Runtime.scene') as string) }, [bots, developmentMode]);

  useEffect(() => {
    const sync = () => set({ connectedBots: bots.state.count, botStatus: bots.state.message });
    sync(); return bots.subscribe(sync);
  }, [bots, set]);
  useEffect(() => {
    const unload = () => { void bots.stop(); };
    window.addEventListener('pagehide', unload);
    return () => { window.removeEventListener('pagehide', unload); void bots.stop('방 또는 행성이 변경되어 봇을 정리했습니다'); };
  }, [bots, roomId, planet, connectionState]);
  useEffect(() => { if (!developmentMode) void bots.stop('개발 모드가 종료되어 봇을 정리했습니다'); }, [bots, developmentMode]);
}
