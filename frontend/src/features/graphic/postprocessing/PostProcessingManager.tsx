import { useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PostProcessing, type WebGPURenderer } from 'three/webgpu';
import { NoColorSpace, RedFormat, RenderTarget, UnsignedByteType, Vector2 } from 'three';
import type Node from 'three/src/nodes/core/Node.js';
import { mrt, output as mrtOutput, pass, renderOutput, smoothstep, vec4 } from 'three/tsl';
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
import {
  CELESTIAL_DISTANCE,
  celestialVisualScene,
} from '@/features/time/celestialScene';
import { CLOUD_MASK_OUTPUT } from '@/features/cloud/cloudMask';

interface Pipeline {
  scenePass: ReturnType<typeof pass>;
  celestialPass: ReturnType<typeof pass>;
  postProcessing: PostProcessing;
}

// 야간 보정 이후의 합성 알파를 0~1 구름 커버리지로 정규화
const CLOUD_COVERAGE_ALPHA_RANGE = 0.14;
const CLOUD_CELESTIAL_OCCLUSION_THRESHOLD = 0.65;

export default function PostProcessingManager({
  depthOfFieldActive = true,
  antialias = false,
}: {
  /** Keep the pipeline warm while bypassing DOF for overview/transition cameras. */
  depthOfFieldActive?: boolean;
  /** Prepare edge smoothing once for the resident planet and its moving overview. */
  antialias?: boolean;
}) {
  const { gl, scene, get } = useThree();
  const renderer = gl as unknown as WebGPURenderer;
  const runtime = useGraphicsRuntime();
  const { enabled, dofEnabled, radialBlurEnabled, speedLinesEnabled } = runtime.effective.values.postprocessing;
  const registerGpuPreparation = useGpuPreparationRegistration();
  const pipelineRef = useRef<Pipeline | null>(null);
  const scenePassRef = useRef<ReturnType<typeof pass> | null>(null);
  const celestialPassRef = useRef<ReturnType<typeof pass> | null>(null);
  const dofBlendRef = useRef(0);

  useLayoutEffect(() => registerSceneViewPreparation(scene, async (camera) => {
    const pipeline = pipelineRef.current;
    if (!pipeline) {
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
  }), [scene, renderer, enabled, dofEnabled, runtime]);

  useLayoutEffect(() => {
    // transmission의 render target별 복사 텍스처 캐시를 재사용하도록 pass 식별자 유지
    const scenePass = pass(scene, get().camera);
    const cloudMaskTexture = scenePass.getTexture(CLOUD_MASK_OUTPUT);
    cloudMaskTexture.format = RedFormat;
    cloudMaskTexture.type = UnsignedByteType;
    cloudMaskTexture.colorSpace = NoColorSpace;
    scenePass.setMRT(mrt({
      output: mrtOutput,
      [CLOUD_MASK_OUTPUT]: vec4(0),
    }));
    const celestialPass = pass(celestialVisualScene, get().camera, { depthBuffer: false });
    celestialPass.setResolutionScale(0.75);
    // 메인 장면 깊이로 가림을 판정하므로 천체 패스 자체의 깊이 텍스처 제거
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
    let pipeline: Pipeline | null = null;
    const ready = runtime.run(() => {
      const scenePass = scenePassRef.current;
      const celestialPass = celestialPassRef.current;
      if (!scenePass || !celestialPass) throw new Error('scene pass 준비 필요');
      const source = scenePass.getTextureNode();
      // WebGPU의 transmission 복사 경로를 유지하되 OFF 효과 노드는 생성하지 않음
      let output: Node = enabled ? source.add(toonOutline(source).sub(source)) : source;
      if (enabled && radialBlurEnabled) output = output.add(dashRadialBlur(source).sub(source));
      if (enabled && speedLinesEnabled) output = output.add(dashSpeedLines(source).sub(source));
      if (enabled && dofEnabled) output = output.add(depthOfField(source, scenePass.getViewZNode()).sub(source));
      if (enabled) output = timeColorGrading(output);
      const celestialSource = celestialPass.getTextureNode();
      const cloudCoverage = scenePass.getTextureNode(CLOUD_MASK_OUTPUT).r
        .div(CLOUD_COVERAGE_ALPHA_RANGE)
        .clamp(0, 1);
      const celestialVisible = scenePass.getViewZNode().lessThan(-CELESTIAL_DISTANCE);
      const celestialTransmittance = smoothstep(
        0,
        CLOUD_CELESTIAL_OCCLUSION_THRESHOLD,
        cloudCoverage,
      ).oneMinus();
      output = output.add(vec4(
        celestialSource.rgb.mul(celestialVisible).mul(celestialTransmittance),
        0,
      ));
      // FXAA는 디스플레이 공간 입력을 사용하므로 출력 변환을 한 번만 적용
      if (antialias) output = fxaa(renderOutput(output, renderer.toneMapping, renderer.outputColorSpace));
      const postProcessing = new PostProcessing(renderer, output);
      postProcessing.outputColorTransform = !antialias;
      pipeline = {
        scenePass,
        celestialPass,
        postProcessing,
      };
      pipelineRef.current = pipeline;
    });
    const unregister = ready ? registerGpuPreparation?.({
      label: 'Post-processing pipeline', meshes: [],
      prepare: async () => {
        if (!pipeline) return;
        pipeline.scenePass.camera = get().camera;
        pipeline.celestialPass.camera = get().camera;
        if (!runtime.run(() => pipeline?.postProcessing.render())) throw new Error('후처리 준비 실패');
      },
      reveal: () => undefined,
    }) : undefined;
    return () => {
      unregister?.();
      if (pipelineRef.current === pipeline) pipelineRef.current = null;
      pipeline?.postProcessing.dispose();
    };
  }, [antialias, enabled, dofEnabled, radialBlurEnabled, speedLinesEnabled, runtime, renderer, scene, get, registerGpuPreparation]);

  useFrame(({ clock, camera }, delta) => {
    if (useLoadingStore.getState().shaderStatus === 'compiling') return;
    const pipeline = pipelineRef.current;
    if (!pipeline) return;
    const success = runtime.run(() => {
      const dofTarget = enabled
        && dofEnabled
        && depthOfFieldActive
        && camera.name !== 'DebugCamera'
        ? 1
        : 0;
      dofBlendRef.current += (dofTarget - dofBlendRef.current)
        * (1 - Math.exp(-Math.min(delta, 0.1) * 3));
      depthOfFieldUniforms.enabled.value = dofBlendRef.current;
      updateDashEffect(clock.elapsedTime, delta);
      const autoClear = gl.autoClear;
      const toneMapping = renderer.toneMapping;
      const outputColorSpace = renderer.outputColorSpace;
      const target = renderer.getRenderTarget();
      const xrEnabled = renderer.xr.enabled;
      try {
        // 후처리 효과를 끈 WebGL2에서도 천체는 이 합성 경로를 사용해야 한다.
        // 직접 렌더 후 천체를 덧그리면 구름 마스크를 적용할 수 없어 별이 구름 위에 보인다.
        pipeline.scenePass.camera = camera;
        pipeline.celestialPass.camera = camera;
        pipeline.postProcessing.render();
      } finally {
        gl.autoClear = autoClear;
        renderer.toneMapping = toneMapping;
        renderer.outputColorSpace = outputColorSpace;
        renderer.xr.enabled = xrEnabled;
        renderer.setRenderTarget(target);
      }
    }, 'scene pass 출력');
    if (success) runtime.rendered();
  }, 1);
  return null;
}
