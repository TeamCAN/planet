import { _roots } from '@react-three/fiber';
import { Quaternion, Vector3 } from 'three';
import { setup, measure, finish } from './_measure-session-client';
import { getGameplayTestContexts } from './_test-tps-gameplay-bridge';
import { setRearViewStaggeringEnabled } from '../features/camera/rearView/rearViewUpdateSchedule';
import { queueEnemyServerState, resetServerSnapshots } from '../features/network/networkEventQueue';
import { useEnemySpawnStore } from '../features/enemy/stores/useEnemySpawnStore';
import { getTimeScale, setTimeScale } from '../features/time/timeRuntime';
const percentile = (values: number[], ratio: number) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * ratio)];

export async function measureTpsP95() {
  const { state } = getGameplayTestContexts(); const root = [..._roots.values()].at(-1);
  if (!state || !root) throw new Error('Playable TPS required');
  setup(); const timeScale = getTimeScale(); setTimeScale(0);
  const position = state.camera.position.clone(), rotation = state.camera.quaternion.clone();
  const forward = state.camera.getWorldDirection(new Vector3()), right = new Vector3().setFromMatrixColumn(state.camera.matrixWorld, 0);
  const up = new Vector3().setFromMatrixColumn(state.camera.matrixWorld, 1), turn = new Quaternion(), yawAxis = new Vector3(0, 1, 0);
  const center = position.clone().addScaledVector(forward, 22);
  const unsubscribe = state.internal.subscribe({ current: ({ clock }) => {
    state.camera.position.copy(position).addScaledVector(right, Math.sin(clock.elapsedTime * 1.1) * .3);
    state.camera.quaternion.copy(rotation).multiply(turn.setFromAxisAngle(yawAxis, Math.sin(clock.elapsedTime * .7) * .015));
    state.camera.updateMatrixWorld();
  } }, .85, root.store);
  const payload = Array.from({ length: 24 }, (_, index) => {
    const p = center.clone().addScaledVector(right, (index % 6 - 2.5) * 2).addScaledVector(up, Math.floor(index / 6) * 1.8 - 3);
    return { id: `p95-${index}`, position: { x: p.x, y: p.y, z: p.z }, rotation: { x: 0, y: 0, z: 0, w: 1 }, hp: 100, maxHp: 100, isElite: index % 5 === 0, moveSpeed: 3 };
  });
  queueEnemyServerState(payload); const timer = setInterval(() => queueEnemyServerState(payload), 50);
  const samples = [];
  try {
    for (const staggered of [false, true, false, true, false]) {
      setRearViewStaggeringEnabled(staggered); await new Promise(resolve => setTimeout(resolve, 1500));
      const capture = (await measure(5000)).capture;
      const frames = capture.frames, cpu = frames.map(frame => frame.cpuMs);
      const overlaps = frames.filter(frame => (frame.counters['Shadow full refresh'] ?? 0) > 0 && (frame.sections['Rear view render']?.calls ?? 0) > 0).length;
      const rearUpdates = frames.filter(frame => (frame.sections['Rear view render']?.calls ?? 0) > 0).length;
      const duration = frames.at(-1)!.startedAt - frames[0].startedAt;
      const sample = { staggered, frames: frames.length, cpuMeanMs: cpu.reduce((a, b) => a + b, 0) / cpu.length,
        cpuP95Ms: percentile(cpu, .95), cpuP99Ms: percentile(cpu, .99), maxMs: Math.max(...cpu),
        overlapPct: 100 * overlaps / frames.length, rearHz: 1000 * rearUpdates / duration,
        deferred: frames.reduce((sum, frame) => sum + (frame.counters['Rear scene update deferred'] ?? 0), 0) };
      samples.push(sample); console.info('TPS P95 A/B', JSON.stringify(sample));
    }
  } finally {
    clearInterval(timer); unsubscribe(); setRearViewStaggeringEnabled(true); setTimeScale(timeScale);
    resetServerSnapshots(); useEnemySpawnStore.getState().reset(); await finish();
  }
  return { samples, limitations: ['Offline production TPS, 24 real enemy models/colliders and gentle camera motion; synthetic snapshots, frozen time of day, no bot transport/combat.',
    'Shared GPU with user apps; repeated CPU and overlap comparisons, not a measured user-session FPS improvement.'] };
}
