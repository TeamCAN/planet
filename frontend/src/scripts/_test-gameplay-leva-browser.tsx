import { createRoot } from 'react-dom/client';
import { folder, Leva, levaStore, useControls } from 'leva';
import { useGameplayTestLeva } from '../global/hooks/leva/useGameplayTestLeva';
import { useWeaponRecoilLeva } from '../global/hooks/leva/useWeaponRecoilLeva';
import { useHitFeelLeva } from '../global/hooks/leva/useHitFeelLeva';
import { useProgressionStore, initialProgression } from '../features/progression/useProgressionStore';
import { useNetworkStore } from '../features/network/stores/useNetworkStore';
import type { ProgressionDebugGrant } from '../features/progression/types';
import { createWorld } from 'koota';
import { WorldProvider } from 'koota/react';
import { usePlayerTeleportLeva } from '../global/hooks/leva/usePlayerTeleportLeva';
import { useRemotePlayerStore } from '../features/player/stores/useRemotePlayerStore';
import { useSceneStore } from '../scenes/stores/useSceneStore';
import { useSessionBotsLeva } from '../global/hooks/leva/useSessionBotsLeva';

// Browser fixture intentionally exports a test runner alongside its local component.
// eslint-disable-next-line react-refresh/only-export-components
function Controls() {
  useControls(() => ({ Runtime: folder({ scene: 'EMBER_PLANET' }, { collapsed: true }) }));
  useGameplayTestLeva(); useWeaponRecoilLeva(); useHitFeelLeva();
  usePlayerTeleportLeva();
  useSessionBotsLeva();
  return <Leva collapsed />;
}
const tick = () => new Promise(resolve => setTimeout(resolve, 60));
function check(value: unknown, message: string) { if (!value) throw new Error(message); }

export async function testGameplayLeva() {
  const requests: ProgressionDebugGrant[] = [];
  useNetworkStore.setState({ connectionState: 'connected', grantProgression: request => requests.push(request) });
  useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
  useProgressionStore.getState().reset();
  const host = document.createElement('div'); document.body.append(host);
  const world = createWorld();
  const root = createRoot(host); root.render(<WorldProvider world={world}><Controls /></WorldProvider>);
  const path = (key: string) => `Gameplay Test.${key}`;
  const multiplayerPath = (key: string) => `Multiplayer Test.${key}`;
  const click = (key: string) => {
    const input = levaStore.getData()[path(key)];
    if (!input || !('onClick' in input)) throw new Error(`Missing ${key} button`);
    input.onClick(levaStore.get);
  };
  try {
    await tick(); await tick();
    for (const folder of ['Gameplay Test', 'Multiplayer Test', 'Weapon Recoil', 'Hit Feel', 'Runtime']) {
      check(levaStore.getFolderSettings(folder).collapsed === true, `${folder} must start collapsed`);
    }
    check(requests.length === 0, 'mount must never grant debug abilities');
    click('+1 level'); click('+10 levels');
    check(JSON.stringify(requests.splice(0)) === '[{"levels":1},{"levels":10}]', 'level buttons request exact server level counts');
    levaStore.set({ [path('invulnerable')]: true }, true);
    await tick();
    check(requests.length === 1 && requests[0].invulnerable === true, 'invulnerability toggle must request server authority');
    useProgressionStore.setState({ frenzyUntil: 123 });
    await tick();
    check(levaStore.get(path('invulnerable')) === true, 'unrelated progression updates must not reset a pending toggle');
    check(levaStore.get(path('status')) === '서버 응답 대기 중', 'unconfirmed settings must never display applied');
    requests.splice(0);
    levaStore.set({ [path('moveSpeedMultiplier')]: 3 }, true);
    await tick();
    check(requests.length === 0, 'speed drag must not flood the server');
    levaStore.emitOnEditEnd(path('moveSpeedMultiplier'));
    check(requests.length === 1 && requests[0].moveSpeedMultiplier === 3, 'speed commits on edit end');
    requests.splice(0);
    useProgressionStore.getState().apply({ result: 'OK', state: { ...initialProgression(), level: 11,
      pendingChoices: 10, revision: 1, debug: { invulnerable: true, moveSpeedMultiplier: 3 } } });
    await tick();
    check(levaStore.get(path('level')) === 11 && levaStore.get(path('pendingChoices')) === 10, 'panel must mirror server progression');
    check(levaStore.get(path('invulnerable')) === true && levaStore.get(path('moveSpeedMultiplier')) === 3, 'panel must mirror server debug settings');
    check(requests.length === 0, 'server synchronization must not send grants back');
    click('테스트 설정 초기화');
    check(requests[0]?.invulnerable === false && requests[0]?.moveSpeedMultiplier === 1, 'reset must disable only debug settings');
    useProgressionStore.getState().apply({ result: 'OK', state: { ...initialProgression(), revision: 2 } });
    await tick();
    check(levaStore.get(path('invulnerable')) === false && levaStore.get(path('moveSpeedMultiplier')) === 1, 'respawn/reset snapshot must clear stale toggles');
    check(String(levaStore.get(path('status'))).includes('백엔드를 재시작'), 'legacy server without debug support must explain the required restart');
    useProgressionStore.getState().apply({ result: 'FORBIDDEN', state: { ...initialProgression(), revision: 3,
      debug: { invulnerable: false, moveSpeedMultiplier: 1 } } });
    await tick();
    check(levaStore.get(path('status')) === '개발 기능 권한이 없습니다', 'server refusal must be visible');
    useRemotePlayerStore.getState().updateRemotePlayer('target-player', { scene: 'EMBER_PLANET',
      position: { x: 0, y: 500, z: 10 }, rotation: { x: 0, y: 0, z: 0, w: 1 } });
    await tick(); await tick();
    const target = levaStore.getInput(multiplayerPath('targetPlayer'));
    check(JSON.stringify(target?.settings).includes('target-player'), 'teleport dropdown must include current same-scene players');
    levaStore.set({ [multiplayerPath('targetPlayer')]: 'target-player' }, true);
    useRemotePlayerStore.getState().removeRemotePlayer('target-player');
    await tick(); await tick();
    check(levaStore.get(multiplayerPath('targetPlayer')) === '', 'departed targets must clear selection');
    useRemotePlayerStore.getState().updateRemotePlayer('ember-player', { scene: 'EMBER_PLANET',
      position: { x: 0, y: 500, z: 10 }, rotation: { x: 0, y: 0, z: 0, w: 1 } });
    useRemotePlayerStore.getState().updateRemotePlayer('snow-player', { scene: 'PLANET',
      position: { x: 0, y: 500, z: 10 }, rotation: { x: 0, y: 0, z: 0, w: 1 } });
    useSceneStore.setState({ currentScene: 'PLANET' });
    levaStore.set({ 'Runtime.scene': 'PLANET' }, true);
    await tick(); await tick();
    const snowOptions = JSON.stringify(levaStore.getInput(multiplayerPath('targetPlayer'))?.settings);
    check(snowOptions.includes('snow-player') && !snowOptions.includes('ember-player'), 'Snow lists only Snow teleport targets');
    check(!levaStore.getInput(path('targetPlayer')), 'teleport is separate from Ember gameplay controls');
    for (const key of ['botCount', '봇 랜덤 소환', '소환한 봇 모두 제거', 'botStatus']) {
      check(levaStore.getInput(multiplayerPath(key)), `missing shared bot control: ${key}`);
    }
    return ['Gameplay Test, Weapon Recoil and Hit Feel folders start collapsed',
      'Exact +1/+10 level requests, invulnerability, speed edit commits and reset verified',
      'Pending toggles survive unrelated updates; old servers and refused requests show explicit errors',
      'Shared Multiplayer Test contains bot controls and filters teleport targets on both planets'];
  } finally { root.unmount(); world.destroy(); host.remove(); useNetworkStore.setState({ grantProgression: null }); useProgressionStore.getState().reset(); }
}
