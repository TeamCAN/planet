import { Vector3, Quaternion, type Object3D, type Scene } from 'three';
import { setup, measure, finish } from './_measure-session-client';
import { getGameplayTestContexts } from './_test-tps-gameplay-bridge';
import { queueEnemyServerState, queueEnemyDeathEvent, resetServerSnapshots } from '../features/network/networkEventQueue';
import type { EnemyServerState } from '../features/network/types';
import { useEnemySpawnStore } from '../features/enemy/stores/useEnemySpawnStore';
import { RearViewSceneRegistry } from '../features/camera/rearView/RearViewSceneRegistry';
import { queueSlimeFragments, clearSlimeFragments } from '../features/enemy/slimeFragmentEvents';
import { useWeaponFxStore } from '../features/weapon/stores/useWeaponFxStore';
import { getTimeScale, setTimeScale } from '../features/time/timeRuntime';

export async function measureTpsMonsters() {
  const { state } = getGameplayTestContexts(); if (!state) throw new Error('Playable TPS required');
  const initial = setup();
  const timeScale = getTimeScale(); setTimeScale(0);
  const forward = state.camera.getWorldDirection(new Vector3()), right = new Vector3().setFromMatrixColumn(state.camera.matrixWorld, 0);
  const up = new Vector3().setFromMatrixColumn(state.camera.matrixWorld, 1);
  const center = state.camera.position.clone().addScaledVector(forward, 22);
  const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), center.clone().normalize());
  const anchor = Array.from({ length: 24 }, (_, index) => center.clone().addScaledVector(right, (index % 6 - 2.5) * 2).addScaledVector(up, Math.floor(index / 6) * 1.8 - 3));
  const refresh = RearViewSceneRegistry.prototype.refresh;
  let rebuilds = 0, rebuildMs = 0, watched = 0, publications = 0, replacements = 0, packets = 0, dispatchMs = 0;
  RearViewSceneRegistry.prototype.refresh = function (scene: Scene) {
    const internal = this as unknown as { scene: Scene | null; dirty: boolean; watched: Object3D[] };
    const changed = internal.scene !== scene || internal.dirty;
    const at = performance.now(); refresh.call(this, scene);
    if (changed) { rebuilds++; rebuildMs += performance.now() - at; watched += internal.watched.length; }
  };
  const unsubscribe = useEnemySpawnStore.subscribe(() => publications++);
  const results = [];
  let serial = 0;
  try {
    for (const scenario of [
      { name: 'none', count: 0 }, { name: 'near-24-stable', count: 24 },
      { name: 'near-24-hidden', count: 24, hidden: true },
      { name: 'near-24-churn-8ps', count: 24, churn: true },
      { name: 'near-24-stable-repeat', count: 24 },
      { name: 'fx-only-60-hits', count: 0, fx: true },
      { name: 'near-24-churn-and-fx', count: 24, churn: true, fx: true },
      { name: 'none-repeat', count: 0 },
    ]) {
      const ids = Array.from({ length: scenario.count }, () => `monster-audit-${serial++}`);
      const payload = (): EnemyServerState[] => ids.map((id, index) => ({ id,
        position: { x: anchor[index].x, y: anchor[index].y, z: anchor[index].z },
        rotation: { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w }, hp: 100, maxHp: 100,
        isElite: index % 5 === 0, moveSpeed: 3, type: 'MELEE' }));
      queueEnemyServerState(payload());
      const packetTimer = setInterval(() => {
        const at = performance.now(); queueEnemyServerState(payload()); packets++; dispatchMs += performance.now() - at;
      }, 50);
      let slot = 0;
      const churnTimer = scenario.churn ? setInterval(() => {
        const index = slot++ % ids.length;
        queueEnemyDeathEvent({ id: ids[index], position: anchor[index], isElite: index % 5 === 0 });
        ids[index] = `monster-audit-${serial++}`; replacements++;
        queueEnemyServerState(payload());
      }, 125) : undefined;
      let fx = 0;
      const fxTimer = scenario.fx ? setInterval(() => {
        const position = anchor[fx++ % anchor.length];
        queueSlimeFragments({ position, direction: up, elite: fx % 5 === 0, weapon: 'RIFLE', killed: fx % 8 === 0 });
        useWeaponFxStore.getState().addImpact(position, { weaponId: 'RIFLE', kind: 'target' });
      }, 1000 / 60) : undefined;
      try {
        await new Promise(resolve => setTimeout(resolve, 2000));
        const group = state.scene.getObjectByName('enemy-visuals');
        if (!group) throw new Error('Production EnemySpawner missing');
        group.visible = !scenario.hidden;
        rebuilds = rebuildMs = watched = publications = replacements = packets = dispatchMs = 0;
        const sample = await measure(5000);
        const frames = sample.capture.frames;
        const stats = { scenario: scenario.name, cpuMeanMs: frames.reduce((sum, frame) => sum + frame.cpuMs, 0) / frames.length,
          frameP50: sample.frameP50, frameP95: sample.frameP95, frameP99: sample.frameP99,
          frameOver16msPct: sample.over16msPct, rebuilds, rebuildMs, watched, publications, replacements, packets, dispatchMs,
          sections: Object.fromEntries(Object.entries(sample.sections).map(([name, value]) => [name, value.total / frames.length])) };
        results.push(stats); console.info('Monster CPU audit', scenario.name, JSON.stringify(stats));
      } finally {
        clearInterval(packetTimer); clearInterval(churnTimer); clearInterval(fxTimer);
        const group = state.scene.getObjectByName('enemy-visuals'); if (group) group.visible = true;
        clearSlimeFragments(); useWeaponFxStore.getState().clear();
      }
    }
  } finally {
    unsubscribe(); RearViewSceneRegistry.prototype.refresh = refresh;
    resetServerSnapshots(); useEnemySpawnStore.getState().reset(); setTimeScale(timeScale); await finish();
  }
  return { initial: initial.snapshot, results, limitations: ['Actual offline TPS scene and EnemySpawner/colliders, synthetic 20Hz snapshots and 8 replacements/sec; no server AI/transport.',
    'Hidden keeps frame callbacks and colliders; FX-only uses synthetic 60 hits/sec.', 'Registry and dispatch times include work outside sampled R3F frames; no exact user-FPS prediction.'] };
}
