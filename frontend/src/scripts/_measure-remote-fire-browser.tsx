import * as THREE from 'three';
import { createRoot, extend, useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect } from 'react';
import WeaponFireFxRenderer from '../features/weapon/WeaponFireFxRenderer';
import { sound } from '../features/audio/sound';
import { soundCatalog } from '../features/audio/soundCatalog';
import { useSettingsStore } from '../features/accounts/settings/stores/useSettingsStore';
import { useWeaponFxStore } from '../features/weapon/stores/useWeaponFxStore';
import { pendingWeaponFires } from '../features/network/networkEventQueue';
import { processRemoteWeaponFireSystem } from '../features/weapon/systems/processRemoteWeaponFireSystem';
import { playWeaponFireSound } from '../features/weapon/weaponFireSound';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * .95)] ?? 0;
type DriverState = { advance: (time: number) => void; scene: THREE.Scene };
function Driver({ ready }: { ready: (state: DriverState) => void }) {
  const state = useThree();
  useLayoutEffect(() => ready({ advance: state.advance, scene: state.scene }), [ready, state]);
  useFrame(({ gl, scene, camera }) => gl.render(scene, camera), 2);
  return <WeaponFireFxRenderer />;
}

export async function measureRemoteFire() {
  const listener = new THREE.AudioListener(); await listener.context.resume();
  const settings = useSettingsStore.getState(), oldAudio = settings.settings.audio;
  settings.updateSettings({ audio: { masterVolume: 1, sfxVolume: 1, musicVolume: 0 } });
  sound.setListener(listener);
  const buffer = await sound.load(soundCatalog.weaponFire.url);
  const active = () => [...(sound as unknown as { active: Set<{ audio: THREE.Audio<GainNode | PannerNode> }> }).active];
  const silentVoice = await playWeaponFireSound('RIFLE', undefined, { x: 500, y: 0, z: -50 });
  const proof = { voiceCreated: Boolean(silentVoice), volume: silentVoice?.getVolume(), activeVoices: active().length,
    bufferSeconds: buffer.duration, audioContextState: listener.context.state, audioTime: listener.context.currentTime };
  if (silentVoice || active().length !== 0) throw new Error(`Out-of-range gunfire must allocate no voice: ${JSON.stringify(proof)}`);
  sound.stopAll();
  extend({ Group: THREE.Group, InstancedMesh: THREE.InstancedMesh });
  const canvas = document.createElement('canvas'); document.body.append(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  const camera = new THREE.PerspectiveCamera(70, 1, .05, 1000); camera.add(listener); camera.updateMatrixWorld();
  const root = createRoot(canvas);
  await root.configure({ gl: renderer, camera, frameloop: 'never', size: { width: 256, height: 256, left: 0, top: 0 } });
  let driver: DriverState | undefined;
  const ready = (state: DriverState) => { driver = state; };
  root.render(<Driver ready={ready} />);
  for (let i = 0; i < 40 && !driver; i++) await sleep(25);
  if (!driver) throw new Error('FX fixture did not mount');
  const originalPlay = sound.play.bind(sound);
  const originalAddFire = useWeaponFxStore.getState().addFire;
  const originalSetMatrix = THREE.InstancedMesh.prototype.setMatrixAt;
  const results = [];
  try {
    // Compile/warm real effect geometry and audio before measuring.
    pendingWeaponFires.push({ shotId: 'warm', weaponId: 'RIFLE', origin: { x: 0, y: 0, z: -5 }, direction: { x: 0, y: 0, z: -1 }, firedAt: Date.now() });
    processRemoteWeaponFireSystem(); driver.advance(performance.now() / 1000); await sleep(300);
    const cases = [
      { name: 'idle', fire: false, far: true, skipAudio: false, skipFx: false },
      { name: 'near-current', fire: true, far: false, skipAudio: false, skipFx: false },
      { name: 'far-current', fire: true, far: true, skipAudio: false, skipFx: false },
      { name: 'far-skip-audio', fire: true, far: true, skipAudio: true, skipFx: false },
      { name: 'far-skip-fx', fire: true, far: true, skipAudio: false, skipFx: true },
      { name: 'far-skip-both', fire: true, far: true, skipAudio: true, skipFx: true },
      { name: 'far-current-repeat', fire: true, far: true, skipAudio: false, skipFx: false },
      { name: 'idle-repeat', fire: false, far: true, skipAudio: false, skipFx: false },
    ];
    for (const scenario of cases) {
      sound.stopAll(); useWeaponFxStore.getState().clear(); pendingWeaponFires.length = 0;
      let matrices = 0, notifications = 0, shots = 0, peakVoices = 0, peakSilentVoices = 0, peakFires = 0;
      const calls: Record<string, number> = {}, nodeMs: Record<string, number> = {};
      const restores: (() => void)[] = [];
      for (const name of ['createPanner', 'createGain', 'createBufferSource'] as const) {
        const context = listener.context as unknown as Record<string, () => AudioNode>;
        const original = context[name].bind(listener.context);
        context[name] = () => { const at = performance.now(); try { calls[name] = (calls[name] ?? 0) + 1; return original(); }
          finally { nodeMs[name] = (nodeMs[name] ?? 0) + performance.now() - at; } };
        restores.push(() => { context[name] = original; });
      }
      const near = (options: { position?: { x: number; y: number; z: number } } | undefined) => !options?.position
        || options.position.x ** 2 + options.position.y ** 2 + options.position.z ** 2 < 250 ** 2;
      sound.play = ((name, options) => scenario.skipAudio && !near(options) ? Promise.resolve(null) : originalPlay(name, options ?? {})) as typeof sound.play;
      useWeaponFxStore.setState({ addFire: (payload, remote) => {
        if (!scenario.skipFx || near({ position: payload.muzzleOrigin ?? payload.origin })) originalAddFire(payload, remote);
      } });
      THREE.InstancedMesh.prototype.setMatrixAt = function (...args) { matrices++; return originalSetMatrix.apply(this, args); };
      const unsubscribe = useWeaponFxStore.subscribe(() => notifications++);
      const times: number[] = [], spatialMs: number[] = [], advanceMs: number[] = [], dispatchMs: number[] = [], draws: number[] = [];
      const started = performance.now(), audioStarted = listener.context.currentTime; let previous = started, produced = 0;
      try {
        while (performance.now() - started < 4000) {
          const now = await new Promise<number>(resolve => requestAnimationFrame(resolve));
          times.push(now - previous); previous = now;
          const wanted = scenario.fire ? Math.floor((now - started) * 19 * 9 / 1000) : 0;
          // Upper-bound rifle workload: continuous 9 rounds/sec × 19, excluding reload pauses.
          while (produced < wanted) {
            const index = produced % 19;
            const origin = { x: scenario.far ? 500 + index : (index - 9) * .12, y: 0, z: scenario.far ? -50 : -5 };
            pendingWeaponFires.push({ shotId: String(++produced), weaponId: 'RIFLE', origin, muzzleOrigin: origin,
              direction: { x: 0, y: 0, z: -1 }, firedAt: Date.now() }); shots++;
          }
          let at = performance.now(); processRemoteWeaponFireSystem(); dispatchMs.push(performance.now() - at);
          // Sound creation resumes after cached-buffer awaits, outside the synchronous dispatch scope.
          await Promise.resolve(); await Promise.resolve();
          at = performance.now(); sound.updateSpatialAudio(); spatialMs.push(performance.now() - at);
          at = performance.now(); driver.advance(now / 1000); advanceMs.push(performance.now() - at);
          draws.push(renderer.info.render.calls);
          const voices = active(); peakVoices = Math.max(peakVoices, voices.length);
          peakSilentVoices = Math.max(peakSilentVoices, voices.filter(v => v.audio.getVolume() === 0).length);
          peakFires = Math.max(peakFires, useWeaponFxStore.getState().fires.length);
        }
        results.push({ ...scenario, frames: times.length, shots, frameMeanMs: mean(times), frameP95Ms: p95(times),
          wallSeconds: (performance.now() - started) / 1000, audioClockSeconds: listener.context.currentTime - audioStarted,
          audioContextState: listener.context.state,
          dispatchMeanMs: mean(dispatchMs), spatialMeanMs: mean(spatialMs), spatialP95Ms: p95(spatialMs),
          advanceMeanMs: mean(advanceMs), advanceP95Ms: p95(advanceMs), drawCallsMean: mean(draws),
          peakVoices, peakSilentVoices, peakFires, instanceMatrices: matrices, notifications, calls, nodeMs });
      } finally {
        unsubscribe(); restores.forEach(fn => fn()); sound.play = originalPlay;
        useWeaponFxStore.setState({ addFire: originalAddFire }); THREE.InstancedMesh.prototype.setMatrixAt = originalSetMatrix;
      }
    }
    return { capturedAt: new Date().toISOString(), backend: 'isolated WebGL fixture', size: [256, 256], proof, results,
      limitations: ['Not the full TPS scene or user FPS. Shared CPU/GPU with the live user browser.',
        '171 shots/sec is an upper bound; live bots have reload pauses. Fixture skips use distance to remove all far sound/FX.',
        'advanceMeanMs includes real WeaponFireFxRenderer updates plus rendering an otherwise empty scene.',
        'Node API times exclude browser audio-thread/HRTF cost and do not cover all JavaScript allocation/GC.',
        'Audio clock progress is reported. Headless audio scheduling/voice peaks are not a prediction of user-device voice counts.'] };
  } finally {
    sound.play = originalPlay; useWeaponFxStore.setState({ addFire: originalAddFire });
    THREE.InstancedMesh.prototype.setMatrixAt = originalSetMatrix;
    sound.stopAll(); sound.setListener(null); useWeaponFxStore.getState().clear(); pendingWeaponFires.length = 0;
    root.unmount(); await sleep(50); canvas.remove(); renderer.dispose();
    settings.updateSettings({ audio: oldAudio });
    await listener.context.close();
  }
}
