// Isolated offline browser benchmark; never imported by production gameplay.
import { _roots } from '@react-three/fiber';
import type { LightShadow, Object3D } from 'three';
import type { GraphicsCSMShadowNode } from '../features/shadow/GraphicsCSMShadowNode';
import { getGameplayTestContexts } from './_test-tps-gameplay-bridge';
import { setup, measure, finish } from './_measure-session-client';
import { useSettingsStore } from '../features/accounts/settings/stores/useSettingsStore';

export async function measureTpsRenderAb() {
  const { state } = getGameplayTestContexts();
  const root = [..._roots.values()].at(-1);
  if (!state || !root) throw new Error('Playable TPS canvas required');
  const setupResult = setup();
  const shadows: LightShadow[] = [], nodes = new Set<GraphicsCSMShadowNode>();
  state.scene.traverse(object => {
    const shadow = (object as Object3D & { shadow?: LightShadow & { shadowNode?: GraphicsCSMShadowNode } }).shadow;
    if (shadow) { shadows.push(shadow); if (shadow.shadowNode) nodes.add(shadow.shadowNode); }
  });
  const settings = useSettingsStore.getState().settings;
  let mode = 'baseline';
  const unsubscribe = state.internal.subscribe({ current: () => {
    if (mode !== 'frozen-shadows' && mode !== 'every-frame-shadows') return;
    const update = mode === 'every-frame-shadows';
    for (const node of nodes) node.setShadowUpdatesActive(update);
    for (const shadow of shadows) shadow.needsUpdate = update;
    for (const node of nodes) for (const light of node.lights) if (light.shadow) light.shadow.needsUpdate = update;
  } }, .98, root.store);
  const renderer = state.gl as unknown as import('three/webgpu').WebGPURenderer;
  const original = renderer.renderObject;
  renderer.renderObject = function (...args) {
    if (mode === 'no-main-submissions' && args[1] === state.scene && args[2] === state.camera) return;
    return original.apply(this, args);
  };
  const samples = [];
  try {
    for (const next of ['baseline', 'every-frame-shadows', 'baseline', 'frozen-shadows', 'baseline', 'no-rear', 'baseline', 'no-main-submissions', 'baseline']) {
      mode = next;
      for (const node of nodes) node.setShadowUpdatesActive(next !== 'frozen-shadows');
      useSettingsStore.setState({ settings: { ...settings, hud: { ...settings.hud,
        rearView: { ...settings.hud.rearView, enabled: next !== 'no-rear' && settings.hud.rearView.enabled } } } });
      await new Promise(resolve => setTimeout(resolve, 1500));
      const result = await measure(3500);
      const frames = result.capture.frames;
      const cpuMeanMs = frames.reduce((sum, frame) => sum + frame.cpuMs, 0) / frames.length;
      const sections = Object.fromEntries(Object.entries(result.sections).map(([name, value]) => [name, value.total / frames.length]));
      samples.push({ mode, cpuMeanMs, frameP50Ms: result.frameP50, frameP95Ms: result.frameP95,
        shadowFrameFraction: frames.filter(frame => (frame.sections['Shadow/aux render']?.calls ?? 0) > 0).length / frames.length,
        shadowDrawMean: frames.reduce((sum, frame) => sum + (frame.counters['Shadow/aux render draws'] ?? 0), 0) / frames.length,
        drawPassP50: result.drawPassP50, sections });
      console.info('TPS render A/B', mode, cpuMeanMs);
    }
  } finally {
    mode = 'baseline'; unsubscribe(); renderer.renderObject = original;
    for (const node of nodes) node.setShadowUpdatesActive(true);
    useSettingsStore.setState({ settings });
    await finish();
  }
  return { setup: setupResult.snapshot, samples, limitations: ['Offline real TPS scene with postprocessing and rear view, fixed camera, no transport or 19-bot combat. CPU comparisons only; not the user FPS.'] };
}
