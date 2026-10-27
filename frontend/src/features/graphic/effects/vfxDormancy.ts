import type { VFXParticleSystem } from 'core-vfx';
import { recordCpuCounter } from '@/global/utils/cpuFrameProfiler';

type ParticleSystem = Pick<VFXParticleSystem, 'spawn' | 'clear' | 'update' | 'uniforms' | 'features' | 'initialized'>;
const states = new WeakMap<ParticleSystem, { remaining: number }>();
const idleResult = Promise.resolve();

function maximumLifetime(system: ParticleSystem, override?: unknown): number {
  if (typeof override === 'number') return override >= 0 && Number.isFinite(override) ? override : Infinity;
  if (Array.isArray(override)) {
    const maximum = Math.max(...override);
    return maximum >= 0 && Number.isFinite(maximum) ? maximum : Infinity;
  }
  const minimumFade = Math.min(
    (system.uniforms.lifetimeMin as unknown as { value?: number } | undefined)?.value ?? 0,
    (system.uniforms.lifetimeMax as unknown as { value?: number } | undefined)?.value ?? 0,
  );
  return minimumFade > 0 && Number.isFinite(minimumFade) ? 1 / minimumFade : Infinity;
}

export function prepareVfxDormancy(system: ParticleSystem): void {
  if (system.features.trails || system.features.trailHistory) return;
  let state = states.get(system);
  if (!state) {
    state = { remaining: system.initialized ? maximumLifetime(system) + 0.05 : 0 };
    states.set(system, state);
    const lifetime = state;
    const spawn = system.spawn;
    system.spawn = function (...args) {
      if (this.initialized) lifetime.remaining = Math.max(lifetime.remaining, maximumLifetime(this, args[4]?.lifetime) + 0.05);
      return spawn.apply(this, args);
    };
    const clear = system.clear;
    system.clear = function () {
      clear.call(this);
      lifetime.remaining = 0;
    };
  }
}

// 마지막 수명 갱신까지 처리하고 다음 spawn에서 즉시 재활성화
export function updateDormantVfx(system: ParticleSystem, delta: number): Promise<void> {
  if (!system.initialized) return idleResult;
  if (system.features.trails || system.features.trailHistory) return system.update(delta);
  prepareVfxDormancy(system);
  const state = states.get(system)!;
  if (state.remaining <= 0) {
    recordCpuCounter('VFX sleeping updates', 1);
    return idleResult;
  }
  state.remaining -= Math.max(0, delta);
  recordCpuCounter('VFX active updates', 1);
  return system.update(delta);
}
