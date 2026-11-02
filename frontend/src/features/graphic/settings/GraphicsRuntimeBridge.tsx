import { useId, useLayoutEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { WebGPURenderer } from 'three/webgpu';
import { readRendererCapabilities } from '../renderer/rendererCapabilities';
import { resolveGraphicsSettings, resizeEffectiveGraphics } from './resolveGraphicsSettings';
import { useGraphicsSettingsStore } from './useGraphicsSettingsStore';
import { GraphicsRuntimeContext } from './GraphicsRuntimeContext';
import type { EffectiveGraphics } from './types';

interface ValidationDevice {
  pushErrorScope: (filter: 'validation') => void;
  popErrorScope: () => Promise<{ message: string } | null>;
  queue: { onSubmittedWorkDone: () => Promise<void> };
}

function subscribeDpr(notify: () => void) {
  let query: MediaQueryList;
  const update = () => {
    query?.removeEventListener('change', update);
    query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    query.addEventListener('change', update);
    notify();
  };
  update();
  window.addEventListener('resize', update);
  return () => {
    query.removeEventListener('change', update);
    window.removeEventListener('resize', update);
  };
}

function createSession(renderer: WebGPURenderer, id: string, revision: number, effective: EffectiveGraphics) {
  let active = true;
  let failed = false;
  let frames = 0;
  let submitted = false;
  const checks: Promise<void>[] = [];
  const device = (renderer.backend as unknown as { device?: ValidationDevice }).device;
  const fail = (error: unknown) => {
    if (failed) return;
    failed = true;
    if (active) {
      console.error('[Graphics runtime] Application failed', error);
      useGraphicsSettingsStore.getState().failApply(revision, error);
    }
  };
  return {
    effective,
    activate: () => { active = true; },
    deactivate: () => { active = false; },
    run: (operation: () => void, label = '그래픽') => {
      if (failed) return false;
      const validate = device && !submitted;
      if (validate) device.pushErrorScope('validation');
      try {
        operation();
        return true;
      } catch (error) {
        fail(new Error(`${label}: ${error instanceof Error ? error.message : String(error)}`));
        return false;
      } finally {
        if (validate) {
          checks.push(device.popErrorScope().then((error) => { if (error) fail(new Error(`${label}: ${error.message}`)); }).catch(fail));
        }
      }
    },
    rendered: (viewportEffective = effective) => {
      frames += 1;
      if (submitted || failed || frames < 2) return;
      submitted = true;
      // 첫 렌더의 지연 생성 자원까지 GPU 제출 완료 후 적용 확인
      void Promise.all([...checks, device?.queue.onSubmittedWorkDone()]).then(() => {
        if (!active || failed) return;
        checks.length = 0;
        useGraphicsSettingsStore.getState().reportRuntime(id, revision, viewportEffective);
      }).catch(fail);
    },
  };
}

export default function GraphicsRuntimeBridge({ children, scope = 'game' }: {
  children: ReactNode;
  scope?: 'game' | 'menu';
}) {
  const id = useId();
  const { gl, size, setDpr, viewport } = useThree();
  const renderer = gl as unknown as WebGPURenderer;
  const capabilities = useMemo(() => readRendererCapabilities(renderer), [renderer]);
  const deviceDpr = useSyncExternalStore(subscribeDpr, () => window.devicePixelRatio, () => 1);
  const requested = useGraphicsSettingsStore((state) => state.requested);
  const revision = useGraphicsSettingsStore((state) => state.revision);
  // Size is target allocation state, not a new graphics application. Keep the
  // validation session and shader settings alive throughout a window resize.
  const baseEffective = useMemo(() => resolveGraphicsSettings(requested, {
    backend: capabilities.backend, maxTextureSize: capabilities.limits.maxTextureSize,
    deviceDpr, width: 1, height: 1, scope,
    postprocessingDisabled: new URLSearchParams(window.location.search).get('postprocessing') === 'false',
  }), [requested, capabilities, deviceDpr, scope]);
  const effective = useMemo(() => resizeEffectiveGraphics(baseEffective, size.width, size.height,
    capabilities.limits.maxTextureSize ?? 2048), [baseEffective, size.width, size.height, capabilities]);
  const session = useMemo(() => createSession(renderer, id, revision, baseEffective), [renderer, id, revision, baseEffective]);
  const runtime = useMemo(() => ({ effective, run: session.run, rendered: () => session.rendered(effective) }), [session, effective]);

  useLayoutEffect(() => useGraphicsSettingsStore.getState().registerRuntime(id), [id]);
  useLayoutEffect(() => {
    session.activate();
    return session.deactivate;
  }, [session]);

  useLayoutEffect(() => {
    // Canvas.configure can restore its own DPR on a parent render (for
    // example when lobby loading ends). Keep the actual drawing buffer in
    // sync with the settings report, even if the requested preset is unchanged.
    if (viewport.dpr !== effective.dpr) session.run(() => setDpr(effective.dpr));
  }, [session, setDpr, effective.dpr, viewport.dpr]);

  useFrame(({ scene, camera }) => {
    if (scope === 'menu' && session.run(() => gl.render(scene, camera))) runtime.rendered();
  }, scope === 'menu' ? 1 : 0);

  return <GraphicsRuntimeContext.Provider value={runtime}>{children}</GraphicsRuntimeContext.Provider>;
}
