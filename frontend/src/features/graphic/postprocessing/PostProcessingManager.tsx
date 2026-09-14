import { useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PostProcessing, type WebGPURenderer } from 'three/webgpu';
import type Node from 'three/src/nodes/core/Node.js';
import { pass, renderOutput } from 'three/tsl';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { dashRadialBlur } from './DashRadialBlurEffect';
import { dashSpeedLines, updateDashEffect } from './DashSpeedLinesEffect';
import { toonOutline } from '../toon/ToonOutlineEffect';
import { depthOfFieldUniforms, depthOfField } from '../shader/tsl/depthOfFieldShader';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { useGpuPreparationRegistration } from '../gpuPreparation/GpuPreparationRegistry';
import { useGraphicsRuntime } from '../settings/GraphicsRuntimeContext';
import { timeColorGrading } from './TimeColorGradingEffect';
import { registerSceneViewPreparation } from '../gpuPreparation/sceneViewPreparation';
import { RenderTarget, Vector2 } from 'three';

interface Pipeline {
  scenePass: ReturnType<typeof pass>;
  postProcessing: PostProcessing;
}

export default function PostProcessingManager({
  depthOfFieldActive = true,
  gameplayEffectsActive = true,
  antialias = false,
}: {
  /** Keep the pipeline warm while bypassing DOF for overview/transition cameras. */
  depthOfFieldActive?: boolean;
  /** Lobby cameras must not inherit dash blur from the last gameplay frame. */
  gameplayEffectsActive?: boolean;
  /** Prepare edge smoothing once for the resident planet and its moving overview. */
  antialias?: boolean;
}) {
  const { gl, scene, get } = useThree();
  const renderer = gl as unknown as WebGPURenderer;
  const runtime = useGraphicsRuntime();
  const { enabled, dofEnabled, radialBlurEnabled, speedLinesEnabled } = runtime.effective.values.postprocessing;
  const useScenePass = antialias || enabled || runtime.effective.backend === 'webgpu';
  const registerGpuPreparation = useGpuPreparationRegistration();
  const pipelineRef = useRef<Pipeline | null>(null);
  const scenePassRef = useRef<ReturnType<typeof pass> | null>(null);
  const dofBlendRef = useRef(0);

  useLayoutEffect(() => registerSceneViewPreparation(scene, async (camera) => {
    const pipeline = pipelineRef.current;
    if (!pipeline) {
      if (useScenePass) throw new Error('Landing render pipeline is not ready');
      const size = renderer.getDrawingBufferSize(new Vector2());
      const temporaryTarget = new RenderTarget(size.x, size.y);
      const previousTarget = renderer.getRenderTarget();
      let completed = false;
      try {
        renderer.setRenderTarget(temporaryTarget);
        renderer.render(scene, camera);
        completed = true;
      } finally {
        renderer.setRenderTarget(previousTarget);
        if (!completed) temporaryTarget.dispose();
      }
      try {
        await renderer.readRenderTargetPixelsAsync(temporaryTarget, 0, 0, 1, 1);
      } finally {
        temporaryTarget.dispose();
      }
      return;
    }
    const previousCamera = pipeline.scenePass.camera;
    const previousDof = depthOfFieldUniforms.enabled.value;
    const target = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    const toneMapping = renderer.toneMapping;
    const outputColorSpace = renderer.outputColorSpace;
    const xrEnabled = renderer.xr.enabled;
    try {
      pipeline.scenePass.camera = camera;
      depthOfFieldUniforms.enabled.value = enabled && dofEnabled ? 1 : 0;
      if (!runtime.run(() => pipeline.postProcessing.render())) {
        throw new Error('Landing render preparation failed');
      }
    } finally {
      pipeline.scenePass.camera = previousCamera;
      depthOfFieldUniforms.enabled.value = previousDof;
      renderer.autoClear = autoClear;
      renderer.toneMapping = toneMapping;
      renderer.outputColorSpace = outputColorSpace;
      renderer.xr.enabled = xrEnabled;
      renderer.setRenderTarget(target);
    }
    // A one-pixel readback waits for submitted GPU work, not just JS/rAF.
    // Keep the same scene-pass target so gameplay reuses its transmission caches.
    await renderer.readRenderTargetPixelsAsync(pipeline.scenePass.renderTarget, 0, 0, 1, 1);
  }), [scene, renderer, enabled, dofEnabled, runtime, useScenePass]);

  useLayoutEffect(() => {
    // transmission의 render target별 복사 텍스처 캐시를 재사용하도록 pass 식별자 유지
    const scenePass = pass(scene, get().camera);
    scenePassRef.current = scenePass;
    return () => {
      scenePassRef.current = null;
      scenePass.dispose();
    };
  }, [scene, get]);

  useLayoutEffect(() => {
    if (!useScenePass) return;
    let pipeline: Pipeline | null = null;
    const ready = runtime.run(() => {
      const scenePass = scenePassRef.current;
      if (!scenePass) throw new Error('scene pass 준비 필요');
      const source = scenePass.getTextureNode();
      // WebGPU의 transmission 복사 경로를 유지하되 OFF 효과 노드는 생성하지 않음
      let output: Node = enabled ? source.add(toonOutline(source).sub(source)) : source;
      if (enabled && radialBlurEnabled) output = output.add(dashRadialBlur(source).sub(source));
      if (enabled && speedLinesEnabled) output = output.add(dashSpeedLines(source).sub(source));
      if (enabled && dofEnabled) output = output.add(depthOfField(source, scenePass.getViewZNode()).sub(source));
      if (enabled) output = timeColorGrading(output);
      // FXAA expects display-space input. Apply output conversion exactly once.
      if (antialias) output = fxaa(renderOutput(output, renderer.toneMapping, renderer.outputColorSpace));
      const postProcessing = new PostProcessing(renderer, output);
      postProcessing.outputColorTransform = !antialias;
      pipeline = { scenePass, postProcessing };
      pipelineRef.current = pipeline;
    });
    const unregister = ready ? registerGpuPreparation?.({
      label: 'Post-processing pipeline', meshes: [],
      prepare: async () => {
        if (!pipeline) return;
        pipeline.scenePass.camera = get().camera;
        if (!runtime.run(() => pipeline?.postProcessing.render())) throw new Error('후처리 준비 실패');
      },
      reveal: () => undefined,
    }) : undefined;
    return () => {
      unregister?.();
      if (pipelineRef.current === pipeline) pipelineRef.current = null;
      pipeline?.postProcessing.dispose();
    };
  }, [antialias, useScenePass, enabled, dofEnabled, radialBlurEnabled, speedLinesEnabled, runtime, renderer, scene, get, registerGpuPreparation]);

  useFrame(({ clock, camera }, delta) => {
    const dofTarget = enabled && dofEnabled && depthOfFieldActive && camera.name !== 'DebugCamera';
    // Disable blur immediately on an overview/return, including frames spent
    // preparing shaders. Fade it in only when the gameplay camera is active.
    dofBlendRef.current = dofTarget
      ? dofBlendRef.current + (1 - dofBlendRef.current) * (1 - Math.exp(-Math.min(delta, 0.1) * 3))
      : 0;
    depthOfFieldUniforms.enabled.value = dofBlendRef.current;
    updateDashEffect(clock.elapsedTime, delta, gameplayEffectsActive);
    if (useLoadingStore.getState().shaderStatus === 'compiling') return;
    if (useScenePass && !pipelineRef.current) return;
    const success = runtime.run(() => {
      const autoClear = gl.autoClear;
      const toneMapping = renderer.toneMapping;
      const outputColorSpace = renderer.outputColorSpace;
      const target = renderer.getRenderTarget();
      const xrEnabled = renderer.xr.enabled;
      try {
        if (useScenePass && pipelineRef.current) {
          pipelineRef.current.scenePass.camera = camera;
          pipelineRef.current.postProcessing.render();
        } else {
          gl.autoClear = true;
          gl.render(scene, camera);
        }
      } finally {
        gl.autoClear = autoClear;
        renderer.toneMapping = toneMapping;
        renderer.outputColorSpace = outputColorSpace;
        renderer.xr.enabled = xrEnabled;
        renderer.setRenderTarget(target);
      }
    }, useScenePass ? 'scene pass 출력' : '직접 렌더');
    if (success) runtime.rendered();
  }, 1);
  return null;
}
