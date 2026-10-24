import { createScenePasses } from './scenePasses';
import { markPoseRenderSubmit } from '@/global/utils/poseTelemetry';
import { FRAME_PRIORITY } from '@/global/framePriorities';
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PostProcessing, type WebGPURenderer } from 'three/webgpu';
import type Node from 'three/src/nodes/core/Node.js';
import { pass, renderOutput, smoothstep, vec4 } from 'three/tsl';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { dashRadialBlur } from './DashRadialBlurEffect';
import { dashSpeedLines, updateDashEffect } from './DashSpeedLinesEffect';
import { toonOutline } from '../toon/ToonOutlineEffect';
import { depthOfFieldUniforms, depthOfField } from '../shader/tsl/depthOfFieldShader';
import { useGpuPreparationRegistration } from '../gpuPreparation/GpuPreparationRegistry';
import { useGraphicsRuntime } from '../settings/GraphicsRuntimeContext';
import { timeColorGrading } from './TimeColorGradingEffect';
import { registerSceneViewPreparation } from '../gpuPreparation/sceneViewPreparation';
import { ColorManagement, NoToneMapping, RenderTarget, Vector2 } from 'three';
import { withPreparationOutput } from '../gpuPreparation/preparationOutput';
import { CELESTIAL_DISTANCE } from '@/features/time/celestialScene';
import { CLOUD_MASK_OUTPUT } from '@/features/cloud/cloudMask';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { useEntryUiStore } from '@/scenes/stores/useEntryUiStore';
import { yieldToLoadingTask } from '@/global/utils/loadingScheduler';
import { useGraphicsSettingsStore } from '../settings/useGraphicsSettingsStore';
import { beginCpuSection, endCpuSection, recordCpuSection } from '@/global/utils/cpuFrameProfiler';

interface Pipeline {
  scenePass: ReturnType<typeof pass>;
  celestialPass: ReturnType<typeof pass> | null;
  dispose: () => void;
  postProcessing: PostProcessing;
}

export default function PostProcessingManager({
  depthOfFieldActive = true,
  gameplayEffectsActive = true,
  antialias = false,
  prepareGameplayEffects = true,
  celestialEffectsActive = true,
}: {
  /** Keep the pipeline warm while bypassing DOF for overview/transition cameras. */
  depthOfFieldActive?: boolean;
  /** Lobby cameras must not inherit dash blur from the last gameplay frame. */
  gameplayEffectsActive?: boolean;
  /** Prepare edge smoothing once for the resident planet and its moving overview. */
  antialias?: boolean;
  prepareGameplayEffects?: boolean;
  celestialEffectsActive?: boolean;
}) {
  const { gl, scene, get } = useThree();
  const renderer = gl as unknown as WebGPURenderer;
  const runtime = useGraphicsRuntime();
  const { enabled, dofEnabled, radialBlurEnabled, speedLinesEnabled } = runtime.effective.values.postprocessing;
  const registerGpuPreparation = useGpuPreparationRegistration();
  const pipelineRef = useRef<Pipeline | null>(null);
  const visiblePipelineRef = useRef<Pipeline | null>(null);
  const passes = useMemo(() => createScenePasses(scene, get().camera, celestialEffectsActive), [scene, get, celestialEffectsActive]);
  useLayoutEffect(() => {
    passes.activate();
    return () => passes.retire();
  }, [passes]);
  const dofBlendRef = useRef(0);
  const preparationOutputRef = useRef<RenderTarget | null>(null);
  const scenePreparationTargetRef = useRef<RenderTarget | null>(null);
  const renderPreparation = useCallback((pipeline: Pipeline) => {
    const size = renderer.getDrawingBufferSize(new Vector2());
    const target = preparationOutputRef.current ??= new RenderTarget(size.x, size.y, { depthBuffer: false });
    target.setSize(size.x, size.y);
    // 준비용 부분 렌더가 사용자가 보는 캔버스를 덮어쓰지 않도록 별도 출력 사용
    return withPreparationOutput(renderer, target, () => pipeline.postProcessing.render());
  }, [renderer]);
  useLayoutEffect(() => () => {
    preparationOutputRef.current?.dispose();
    preparationOutputRef.current = null;
    scenePreparationTargetRef.current?.dispose();
    scenePreparationTargetRef.current = null;
  }, []);

  useLayoutEffect(() => registerSceneViewPreparation(scene, async (camera) => {
    const pipeline = pipelineRef.current;
    if (!pipeline) throw new Error('Landing render pipeline is not ready');
    const previousCamera = pipeline.scenePass.camera;
    const target = renderer.getRenderTarget();
    const mrtState = renderer.getMRT();
    const autoClear = renderer.autoClear;
    const toneMapping = renderer.toneMapping;
    const outputColorSpace = renderer.outputColorSpace;
    const size = renderer.getDrawingBufferSize(new Vector2());
    if (scenePreparationTargetRef.current && scenePreparationTargetRef.current.textures.length !== pipeline.scenePass.renderTarget.textures.length) {
      scenePreparationTargetRef.current.dispose(); scenePreparationTargetRef.current = null;
    }
    const preparationTarget = scenePreparationTargetRef.current
      ??= pipeline.scenePass.renderTarget.clone();
    preparationTarget.setSize(size.x, size.y);
    try {
      pipeline.scenePass.camera = camera;
      renderer.setRenderTarget(preparationTarget);
      renderer.setMRT(pipeline.scenePass.getMRT());
      renderer.toneMapping = NoToneMapping;
      renderer.outputColorSpace = ColorManagement.workingColorSpace;
      if (!runtime.run(() => renderer.render(scene, camera))) {
        throw new Error(`Landing render preparation failed: ${useGraphicsSettingsStore.getState().error || 'runtime unavailable'}`);
      }
    } finally {
      pipeline.scenePass.camera = previousCamera;
      renderer.autoClear = autoClear;
      renderer.toneMapping = toneMapping;
      renderer.outputColorSpace = outputColorSpace;
      renderer.setRenderTarget(target);
      renderer.setMRT(mrtState);
    }
    await renderer.readRenderTargetPixelsAsync(preparationTarget, 0, 0, 1, 1);
  }, (camera) => {
    const pipeline = pipelineRef.current;
    if (!pipeline) throw new Error('Scene compile pipeline is not ready');
    const target = renderer.getRenderTarget();
    const mrt = renderer.getMRT();
    const toneMapping = renderer.toneMapping;
    const outputColorSpace = renderer.outputColorSpace;
    const size = renderer.getDrawingBufferSize(new Vector2());
    if (scenePreparationTargetRef.current && scenePreparationTargetRef.current.textures.length !== pipeline.scenePass.renderTarget.textures.length) {
      scenePreparationTargetRef.current.dispose(); scenePreparationTargetRef.current = null;
    }
    const preparationTarget = scenePreparationTargetRef.current
      ??= pipeline.scenePass.renderTarget.clone();
    preparationTarget.setSize(size.x, size.y);
    try {
      renderer.setRenderTarget(preparationTarget);
      renderer.setMRT(pipeline.scenePass.getMRT());
      renderer.toneMapping = NoToneMapping;
      renderer.outputColorSpace = ColorManagement.workingColorSpace;
      // WebGPU compileAsync의 미완성 바인딩을 피하기 위한 실제 렌더 준비
      renderer.render(scene, camera);
      return Promise.resolve();
    } finally {
      renderer.setRenderTarget(target);
      renderer.setMRT(mrt);
      renderer.toneMapping = toneMapping;
      renderer.outputColorSpace = outputColorSpace;
    }
  }), [scene, renderer, runtime]);

  useLayoutEffect(() => {
    let pipeline: Pipeline | null = null;
    const ready = runtime.run(() => {
      const { scenePass, celestialPass } = passes;
      const source = scenePass.getTextureNode();
      // WebGPU의 transmission 복사 경로를 유지하되 OFF 효과 노드는 생성하지 않음
      let output: Node = enabled ? source.add(toonOutline(source).sub(source)) : source;
      if (prepareGameplayEffects && enabled && radialBlurEnabled) output = output.add(dashRadialBlur(source).sub(source));
      if (prepareGameplayEffects && enabled && speedLinesEnabled) output = output.add(dashSpeedLines(source).sub(source));
      if (prepareGameplayEffects && enabled && dofEnabled) output = output.add(depthOfField(source, scenePass.getViewZNode()).sub(source));
      if (enabled) output = timeColorGrading(output);
      if (celestialPass) {
        const celestialSource = celestialPass.getTextureNode();
        const cloudCoverage = scenePass.getTextureNode(CLOUD_MASK_OUTPUT).r.div(0.14).clamp(0, 1);
        const celestialVisible = scenePass.getViewZNode().lessThan(-CELESTIAL_DISTANCE);
        const transmittance = smoothstep(0, 0.65, cloudCoverage).oneMinus();
        output = output.add(vec4(celestialSource.rgb.mul(celestialVisible).mul(transmittance), 0));
      }
      // FXAA expects display-space input. Apply output conversion exactly once.
      if (antialias) output = fxaa(renderOutput(output, renderer.toneMapping, renderer.outputColorSpace));
      const postProcessing = new PostProcessing(renderer, output);
      postProcessing.outputColorTransform = !antialias;
      passes.acquire();
      let disposed = false;
      pipeline = { scenePass, celestialPass, postProcessing, dispose: () => {
        if (disposed) return;
        disposed = true; postProcessing.dispose(); passes.release();
      } };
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
            await yieldToLoadingTask();
          }
        }
        pipeline.scenePass.camera = get().camera;
        if (pipeline.celestialPass) pipeline.celestialPass.camera = get().camera;
        if (!visiblePipelineRef.current) {
          const hidden: { object: import('three').Object3D; visible: boolean }[] = [];
          scene.traverse((object) => {
            if (!('geometry' in object)) return;
            hidden.push({ object, visible: object.visible });
            object.visible = false;
          });
          try {
            // 후처리 그래프의 지연 생성 target·pass 설정을 메시 컴파일보다 먼저 확정
            if (!runtime.run(() => renderPreparation(preparedPipeline))) throw new Error('후처리 그래프 초기화 실패');
          } finally {
            hidden.forEach(({ object, visible }) => { object.visible = visible; });
          }
          await yieldToLoadingTask();
          await yieldToLoadingTask();
          if (pipelineRef.current !== preparedPipeline) return;
        }
        // 전체 후처리 그래프는 메시 수와 무관하므로 한 번만 준비
        if (!runtime.run(() => renderPreparation(preparedPipeline))) throw new Error('후처리 준비 실패');
        const preparationOutput = preparationOutputRef.current;
        if (!preparationOutput) throw new Error('후처리 준비 출력이 없습니다');
        await renderer.readRenderTargetPixelsAsync(preparationOutput, 0, 0, 1, 1);
        if (pipelineRef.current === preparedPipeline) {
          const previous = visiblePipelineRef.current;
          visiblePipelineRef.current = preparedPipeline;
          if (previous && previous !== preparedPipeline) previous.dispose();
        }
      },
      reveal: () => undefined,
    }) : undefined;
    return () => {
      unregister?.();
      if (pipelineRef.current === pipeline) pipelineRef.current = null;
      if (visiblePipelineRef.current !== pipeline) pipeline?.dispose();
    };
  }, [passes, antialias, prepareGameplayEffects, enabled, dofEnabled, radialBlurEnabled, speedLinesEnabled, runtime, renderer, scene, get, registerGpuPreparation, renderPreparation]);

  useLayoutEffect(() => () => {
    visiblePipelineRef.current?.dispose();
    visiblePipelineRef.current = null;
  }, []);

  useFrame(({ clock, camera }, delta) => {
    if (enabled && dofEnabled && prepareGameplayEffects) {
      const dofTarget = depthOfFieldActive && camera.name !== 'DebugCamera';
      // 카메라 전환 중 DOF 강도 보간
      dofBlendRef.current = dofTarget
        ? dofBlendRef.current + (1 - dofBlendRef.current) * (1 - Math.exp(-Math.min(delta, 0.1) * 3))
        : 0;
      depthOfFieldUniforms.enabled.value = dofBlendRef.current;
    }
    if (enabled && prepareGameplayEffects && (radialBlurEnabled || speedLinesEnabled)) {
      updateDashEffect(clock.elapsedTime, delta, gameplayEffectsActive);
    }
    if (useSceneStore.getState().currentScene === 'PLANET_SELECT' && !useEntryUiStore.getState().previewReady) return;
    if (!visiblePipelineRef.current) return;
    const scope = beginCpuSection('Render + post');
    let success: boolean;
    try {
      success = runtime.run(() => {
        const autoClear = gl.autoClear;
        const target = renderer.getRenderTarget();
        try {
          const pipeline = visiblePipelineRef.current;
          if (pipeline) {
            pipeline.scenePass.camera = camera;
            if (pipeline.celestialPass) pipeline.celestialPass.camera = camera;
            pipeline.postProcessing.render();
          }
        } finally {
          gl.autoClear = autoClear;
          renderer.setRenderTarget(target);
        }
      }, 'scene pass 출력');
    } finally {
      if (scope) recordCpuSection('Render setup', Math.max(0, performance.now() - scope.startedAt - scope.childMs));
      endCpuSection(scope);
    }
    if (success) markPoseRenderSubmit();
    // Frames from the previous pipeline do not validate the requested settings.
    if (success && visiblePipelineRef.current === pipelineRef.current) runtime.rendered();
  }, FRAME_PRIORITY.render);
  return null;
}
