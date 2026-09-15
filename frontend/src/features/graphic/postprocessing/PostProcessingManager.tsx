import { useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PostProcessing, type WebGPURenderer } from 'three/webgpu';
import type Node from 'three/src/nodes/core/Node.js';
import { mrt, output as sceneOutput, pass, renderOutput, smoothstep, vec4 } from 'three/tsl';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { dashRadialBlur } from './DashRadialBlurEffect';
import { dashSpeedLines, updateDashEffect } from './DashSpeedLinesEffect';
import { toonOutline } from '../toon/ToonOutlineEffect';
import { depthOfFieldUniforms, depthOfField } from '../shader/tsl/depthOfFieldShader';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { useGpuPreparationRegistration } from '../gpuPreparation/GpuPreparationRegistry';
import { useGraphicsRuntime } from '../settings/GraphicsRuntimeContext';
import { timeColorGrading } from './TimeColorGradingEffect';
import { compileSceneView, compileWithoutFrameCopies, registerSceneViewPreparation } from '../gpuPreparation/sceneViewPreparation';
import { ColorManagement, NoColorSpace, NoToneMapping, RedFormat, RenderTarget, UnsignedByteType, Vector2 } from 'three';
import { CELESTIAL_DISTANCE, celestialVisualScene } from '@/features/time/celestialScene';
import { CLOUD_MASK_OUTPUT } from '@/features/cloud/cloudMask';
import { prepareSceneInBatches } from '../gpuPreparation/sceneBatchPreparation';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { useEntryUiStore } from '@/scenes/stores/useEntryUiStore';

interface Pipeline {
  scenePass: ReturnType<typeof pass>;
  celestialPass: ReturnType<typeof pass>;
  postProcessing: PostProcessing;
}

export default function PostProcessingManager({
  depthOfFieldActive = true,
  gameplayEffectsActive = true,
  antialias = false,
  prepareGameplayEffects = true,
}: {
  /** Keep the pipeline warm while bypassing DOF for overview/transition cameras. */
  depthOfFieldActive?: boolean;
  /** Lobby cameras must not inherit dash blur from the last gameplay frame. */
  gameplayEffectsActive?: boolean;
  /** Prepare edge smoothing once for the resident planet and its moving overview. */
  antialias?: boolean;
  prepareGameplayEffects?: boolean;
}) {
  const { gl, scene, get } = useThree();
  const renderer = gl as unknown as WebGPURenderer;
  const runtime = useGraphicsRuntime();
  const { enabled, dofEnabled, radialBlurEnabled, speedLinesEnabled } = runtime.effective.values.postprocessing;
  // Low/WebGL also needs cloud occlusion and celestial composition.
  const useScenePass = true;
  const registerGpuPreparation = useGpuPreparationRegistration();
  const pipelineRef = useRef<Pipeline | null>(null);
  const visiblePipelineRef = useRef<Pipeline | null>(null);
  const scenePassRef = useRef<ReturnType<typeof pass> | null>(null);
  const celestialPassRef = useRef<ReturnType<typeof pass> | null>(null);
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
    const previousCelestialCamera = pipeline.celestialPass.camera;
    const previousDof = depthOfFieldUniforms.enabled.value;
    const target = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    const toneMapping = renderer.toneMapping;
    const outputColorSpace = renderer.outputColorSpace;
    const xrEnabled = renderer.xr.enabled;
    try {
      pipeline.scenePass.camera = camera;
      pipeline.celestialPass.camera = camera;
      depthOfFieldUniforms.enabled.value = enabled && dofEnabled && depthOfFieldActive ? 1 : 0;
      if (!runtime.run(() => pipeline.postProcessing.render())) {
        throw new Error('Landing render preparation failed');
      }
    } finally {
      pipeline.scenePass.camera = previousCamera;
      pipeline.celestialPass.camera = previousCelestialCamera;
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
  }, (camera) => {
    const pipeline = pipelineRef.current;
    if (!pipeline) throw new Error('Scene compile pipeline is not ready');
    const target = renderer.getRenderTarget();
    const mrt = renderer.getMRT();
    const toneMapping = renderer.toneMapping;
    const outputColorSpace = renderer.outputColorSpace;
    try {
      renderer.setRenderTarget(pipeline.scenePass.renderTarget);
      renderer.setMRT(pipeline.scenePass.getMRT());
      renderer.toneMapping = NoToneMapping;
      renderer.outputColorSpace = ColorManagement.workingColorSpace;
      return compileWithoutFrameCopies(renderer, () => renderer.compileAsync(scene, camera)).then(() => undefined);
    } finally {
      renderer.setRenderTarget(target);
      renderer.setMRT(mrt);
      renderer.toneMapping = toneMapping;
      renderer.outputColorSpace = outputColorSpace;
    }
  }), [scene, renderer, enabled, dofEnabled, depthOfFieldActive, runtime, useScenePass]);

  useLayoutEffect(() => {
    // transmission의 render target별 복사 텍스처 캐시를 재사용하도록 pass 식별자 유지
    const scenePass = pass(scene, get().camera);
    const cloudMaskTexture = scenePass.getTexture(CLOUD_MASK_OUTPUT);
    cloudMaskTexture.format = RedFormat;
    cloudMaskTexture.type = UnsignedByteType;
    cloudMaskTexture.colorSpace = NoColorSpace;
    scenePass.setMRT(mrt({ output: sceneOutput, [CLOUD_MASK_OUTPUT]: vec4(0) }));
    const celestialPass = pass(celestialVisualScene, get().camera, { depthBuffer: false });
    celestialPass.setResolutionScale(0.75);
    celestialPass.renderTarget.depthTexture = null;
    scenePassRef.current = scenePass;
    celestialPassRef.current = celestialPass;
    return () => {
      scenePassRef.current = null;
      celestialPassRef.current = null;
      scenePass.dispose();
      celestialPass.dispose();
    };
  }, [scene, get]);

  useLayoutEffect(() => {
    if (!useScenePass) return;
    let pipeline: Pipeline | null = null;
    const ready = runtime.run(() => {
      const scenePass = scenePassRef.current;
      const celestialPass = celestialPassRef.current;
      if (!scenePass || !celestialPass) throw new Error('scene pass 준비 필요');
      const source = scenePass.getTextureNode();
      // WebGPU의 transmission 복사 경로를 유지하되 OFF 효과 노드는 생성하지 않음
      let output: Node = enabled ? source.add(toonOutline(source).sub(source)) : source;
      if (prepareGameplayEffects && enabled && radialBlurEnabled) output = output.add(dashRadialBlur(source).sub(source));
      if (prepareGameplayEffects && enabled && speedLinesEnabled) output = output.add(dashSpeedLines(source).sub(source));
      if (prepareGameplayEffects && enabled && dofEnabled) output = output.add(depthOfField(source, scenePass.getViewZNode()).sub(source));
      if (enabled) output = timeColorGrading(output);
      const celestialSource = celestialPass.getTextureNode();
      const cloudCoverage = scenePass.getTextureNode(CLOUD_MASK_OUTPUT).r.div(0.14).clamp(0, 1);
      const celestialVisible = scenePass.getViewZNode().lessThan(-CELESTIAL_DISTANCE);
      const transmittance = smoothstep(0, 0.65, cloudCoverage).oneMinus();
      output = output.add(vec4(celestialSource.rgb.mul(celestialVisible).mul(transmittance), 0));
      // FXAA expects display-space input. Apply output conversion exactly once.
      if (antialias) output = fxaa(renderOutput(output, renderer.toneMapping, renderer.outputColorSpace));
      const postProcessing = new PostProcessing(renderer, output);
      postProcessing.outputColorTransform = !antialias;
      pipeline = { scenePass, celestialPass, postProcessing };
      pipelineRef.current = pipeline;
    });
    const unregister = ready ? registerGpuPreparation?.({
      label: 'Post-processing pipeline', meshes: [],
      prepare: async () => {
        if (!pipeline) return;
        const preparedPipeline = pipeline;
        if (useSceneStore.getState().currentScene === 'PLANET_SELECT') {
          while (['preview-terrain-meshes', 'preview-water-meshes', 'snow-shell-meshes', 'preview-ice-plates'].some((name) => scene.getObjectByName(name)?.userData.prepared !== true)) {
            if (pipelineRef.current !== preparedPipeline) return;
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          }
        }
        pipeline.scenePass.camera = get().camera;
        pipeline.celestialPass.camera = get().camera;
        if (!visiblePipelineRef.current) {
          const hidden: { object: import('three').Object3D; visible: boolean }[] = [];
          scene.traverse((object) => {
            if (!('geometry' in object)) return;
            hidden.push({ object, visible: object.visible });
            object.visible = false;
          });
          try {
            // 후처리 그래프의 지연 생성 target·pass 설정을 메시 컴파일보다 먼저 확정
            if (!runtime.run(() => preparedPipeline.postProcessing.render())) throw new Error('후처리 그래프 초기화 실패');
          } finally {
            hidden.forEach(({ object, visible }) => { object.visible = visible; });
          }
          await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          if (pipelineRef.current !== preparedPipeline) return;
        }
        await prepareSceneInBatches(scene, get().camera, () => compileSceneView(scene, get().camera), () => {
          if (!runtime.run(() => pipeline?.postProcessing.render())) throw new Error('후처리 준비 실패');
        }, () => pipelineRef.current !== pipeline);
        if (pipelineRef.current === preparedPipeline) {
          const previous = visiblePipelineRef.current;
          visiblePipelineRef.current = preparedPipeline;
          if (previous && previous !== preparedPipeline) previous.postProcessing.dispose();
        }
      },
      reveal: () => undefined,
    }) : undefined;
    return () => {
      unregister?.();
      if (pipelineRef.current === pipeline) pipelineRef.current = null;
      if (visiblePipelineRef.current !== pipeline) pipeline?.postProcessing.dispose();
    };
  }, [antialias, prepareGameplayEffects, useScenePass, enabled, dofEnabled, radialBlurEnabled, speedLinesEnabled, runtime, renderer, scene, get, registerGpuPreparation]);

  useLayoutEffect(() => () => {
    visiblePipelineRef.current?.postProcessing.dispose();
    visiblePipelineRef.current = null;
  }, []);

  useFrame(({ clock, camera }, delta) => {
    const dofTarget = enabled && dofEnabled && depthOfFieldActive && camera.name !== 'DebugCamera';
    // Disable blur immediately on an overview/return, including frames spent
    // preparing shaders. Fade it in only when the gameplay camera is active.
    dofBlendRef.current = dofTarget
      ? dofBlendRef.current + (1 - dofBlendRef.current) * (1 - Math.exp(-Math.min(delta, 0.1) * 3))
      : 0;
    depthOfFieldUniforms.enabled.value = dofBlendRef.current;
    updateDashEffect(clock.elapsedTime, delta, gameplayEffectsActive);
    if (useLoadingStore.getState().shaderStatus === 'compiling' && !visiblePipelineRef.current) return;
    if (useSceneStore.getState().currentScene === 'PLANET_SELECT' && !useEntryUiStore.getState().previewReady) return;
    if (useScenePass && !pipelineRef.current) return;
    const success = runtime.run(() => {
      const autoClear = gl.autoClear;
      const toneMapping = renderer.toneMapping;
      const outputColorSpace = renderer.outputColorSpace;
      const target = renderer.getRenderTarget();
      const xrEnabled = renderer.xr.enabled;
      try {
        const pipeline = visiblePipelineRef.current ?? pipelineRef.current;
        if (useScenePass && pipeline) {
          pipeline.scenePass.camera = camera;
          pipeline.celestialPass.camera = camera;
          pipeline.postProcessing.render();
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
