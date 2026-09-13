import { useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PostProcessing, type WebGPURenderer } from 'three/webgpu';
import { NoColorSpace, RedFormat, Scene, UnsignedByteType } from 'three';
import type Node from 'three/src/nodes/core/Node.js';
import { mrt, output, pass, smoothstep, vec4 } from 'three/tsl';
import { dashRadialBlur } from './DashRadialBlurEffect';
import { dashSpeedLines, updateDashEffect } from './DashSpeedLinesEffect';
import { toonOutline } from '../toon/ToonOutlineEffect';
import { depthOfFieldUniforms, depthOfField } from '../shader/tsl/depthOfFieldShader';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { useGpuPreparationRegistration } from '../gpuPreparation/GpuPreparationRegistry';
import { useGraphicsRuntime } from '../settings/GraphicsRuntimeContext';
import { timeColorGrading } from './TimeColorGradingEffect';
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

// 야간 시간 보정까지 적용된 합성 알파의 상한을 0~1 커버리지로 정규화한다.
const CLOUD_COVERAGE_ALPHA_RANGE = 0.14;
const CLOUD_CELESTIAL_OCCLUSION_THRESHOLD = 0.65;
const outputBootstrapScene = new Scene();

export default function PostProcessingManager() {
  const { gl, scene, get } = useThree();
  const renderer = gl as unknown as WebGPURenderer;
  const runtime = useGraphicsRuntime();
  const { enabled, dofEnabled, radialBlurEnabled, speedLinesEnabled } = runtime.effective.values.postprocessing;
  const registerGpuPreparation = useGpuPreparationRegistration();
  const pipelineRef = useRef<Pipeline | null>(null);
  const scenePassRef = useRef<ReturnType<typeof pass> | null>(null);
  const celestialPassRef = useRef<ReturnType<typeof pass> | null>(null);
  const outputInitializedRef = useRef(false);

  useLayoutEffect(() => {
    // transmission의 render target별 복사 텍스처 캐시를 재사용하도록 pass 식별자 유지
    const scenePass = pass(scene, get().camera);
    const cloudMaskTexture = scenePass.getTexture(CLOUD_MASK_OUTPUT);
    cloudMaskTexture.format = RedFormat;
    cloudMaskTexture.type = UnsignedByteType;
    cloudMaskTexture.colorSpace = NoColorSpace;
    scenePass.setMRT(mrt({
      output,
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
      pipeline = {
        scenePass,
        celestialPass,
        postProcessing: new PostProcessing(renderer, output),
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
  }, [enabled, dofEnabled, radialBlurEnabled, speedLinesEnabled, runtime, renderer, scene, get, registerGpuPreparation]);

  useFrame(({ clock, camera, size }, delta) => {
    if (useLoadingStore.getState().shaderStatus !== 'complete') {
      if (!outputInitializedRef.current) {
        const target = renderer.getRenderTarget();
        // 비동기 WebGPU 초기화 뒤 현재 Canvas 크기를 backend attachment에 재반영
        renderer.setSize(size.width, size.height, false);
        renderer.setRenderTarget(null);
        renderer.render(outputBootstrapScene, camera);
        renderer.setRenderTarget(target);
        outputInitializedRef.current = true;
      }
      return;
    }
    const pipeline = pipelineRef.current;
    if (!pipeline) return;
    const success = runtime.run(() => {
      depthOfFieldUniforms.enabled.value = enabled && dofEnabled && camera.name !== 'DebugCamera' ? 1 : 0;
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
