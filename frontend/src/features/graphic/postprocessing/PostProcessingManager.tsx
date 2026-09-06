import { useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PostProcessing, type WebGPURenderer } from 'three/webgpu';
import { NoColorSpace, RedFormat, UnsignedByteType } from 'three';
import type Node from 'three/src/nodes/core/Node.js';
import { mrt, output, pass, vec4 } from 'three/tsl';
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

const CLOUD_CELESTIAL_EXTINCTION = 3;

export default function PostProcessingManager() {
  const { gl, scene, get } = useThree();
  const renderer = gl as unknown as WebGPURenderer;
  const runtime = useGraphicsRuntime();
  const { enabled, dofEnabled, radialBlurEnabled, speedLinesEnabled } = runtime.effective.values.postprocessing;
  const useScenePass = enabled || runtime.effective.backend === 'webgpu';
  const registerGpuPreparation = useGpuPreparationRegistration();
  const pipelineRef = useRef<Pipeline | null>(null);
  const scenePassRef = useRef<ReturnType<typeof pass> | null>(null);
  const celestialPassRef = useRef<ReturnType<typeof pass> | null>(null);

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
    if (!useScenePass) return;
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
      const cloudCoverage = scenePass.getTextureNode(CLOUD_MASK_OUTPUT).r;
      const celestialVisible = scenePass.getViewZNode().lessThan(-CELESTIAL_DISTANCE);
      const celestialTransmittance = cloudCoverage
        .mul(CLOUD_CELESTIAL_EXTINCTION)
        .clamp(0, 1)
        .oneMinus();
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
  }, [useScenePass, enabled, dofEnabled, radialBlurEnabled, speedLinesEnabled, runtime, renderer, scene, get, registerGpuPreparation]);

  useFrame(({ clock, camera }, delta) => {
    if (useLoadingStore.getState().shaderStatus === 'compiling') return;
    if (useScenePass && !pipelineRef.current) return;
    const success = runtime.run(() => {
      depthOfFieldUniforms.enabled.value = enabled && dofEnabled && camera.name !== 'DebugCamera' ? 1 : 0;
      updateDashEffect(clock.elapsedTime, delta);
      const autoClear = gl.autoClear;
      const toneMapping = renderer.toneMapping;
      const outputColorSpace = renderer.outputColorSpace;
      const target = renderer.getRenderTarget();
      const xrEnabled = renderer.xr.enabled;
      try {
        if (useScenePass && pipelineRef.current) {
          pipelineRef.current.scenePass.camera = camera;
          pipelineRef.current.celestialPass.camera = camera;
          pipelineRef.current.postProcessing.render();
        } else {
          gl.autoClear = true;
          gl.render(scene, camera);
          gl.autoClear = false;
          gl.render(celestialVisualScene, camera);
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
