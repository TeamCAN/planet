import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { Camera } from 'three';
import { PostProcessing, WebGPURenderer } from 'three/webgpu';
import { pass } from 'three/tsl';
import { dashRadialBlur } from '@/features/graphic/postprocessing/DashRadialBlurEffect';
import {
  dashSpeedLines,
  updateDashEffect,
} from '@/features/graphic/postprocessing/DashSpeedLinesEffect';
import { toonOutline } from '@/features/graphic/toon/ToonOutlineEffect';
import {
  depthOfFieldUniforms,
  depthOfField,
} from '@/features/graphic/shader/tsl/depthOfFieldShader';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { useGpuPreparationRegistration } from '@/features/graphic/gpuPreparation/GpuPreparationRegistry';

type ScenePassNode = ReturnType<typeof pass>;

function updateScenePassCamera(scenePass: ScenePassNode, camera: Camera): void {
  scenePass.camera = camera;
}

interface PostProcessingManagerProps {
  active?: boolean;
}

export default function PostProcessingManager({
  active = true,
}: PostProcessingManagerProps) {
  const { gl, scene, camera: initialCamera, get } = useThree();
  const registerGpuPreparation = useGpuPreparationRegistration();
  const isPreparingGpu = useLoadingStore((state) => state.shaderStatus === 'compiling');
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  const [pipeline] = useState(() => {
    const renderer = gl as unknown as WebGPURenderer;
    const scenePass = pass(scene, initialCamera);
    const sceneOutput = scenePass.getTextureNode();
    const toonOutput = toonOutline(sceneOutput);
    const radialBlurOutput = dashRadialBlur(sceneOutput);
    const speedLinesOutput = dashSpeedLines(sceneOutput);
    const depthOfFieldOutput = depthOfField(sceneOutput, scenePass.getViewZNode());
    const combinedOutput = sceneOutput
      .add(toonOutput.sub(sceneOutput))
      .add(radialBlurOutput.sub(sceneOutput))
      .add(speedLinesOutput.sub(sceneOutput))
      .add(depthOfFieldOutput.sub(sceneOutput));
    const postProcessing = new PostProcessing(renderer, combinedOutput);

    return {
      postProcessing,
      scenePass,
      dispose: () => {
        postProcessing.dispose();
        scenePass.dispose();
      },
    };
  });

  useEffect(() => () => pipeline.dispose(), [pipeline]);

  useLayoutEffect(() => {
    if (!registerGpuPreparation) return;
    return registerGpuPreparation({
      label: 'Post-processing pipeline',
      meshes: [],
      // Do not compile a disabled pipeline. Its current TSL graph is invalid
      // under WebGPU and compiling it poisons the frame before the normal
      // scene renderer gets a chance to draw.
      prepare: active ? async () => {
          updateScenePassCamera(pipeline.scenePass, get().camera);
          pipeline.postProcessing.render();
        } : undefined,
      reveal: () => undefined,
    });
  }, [active, get, pipeline, registerGpuPreparation]);

  useFrame(({ clock, camera }, delta) => {
    if (isPreparingGpu) return;
    if (pipeline.scenePass) updateScenePassCamera(pipeline.scenePass, camera);
    depthOfFieldUniforms.enabled.value = camera.name === 'DebugCamera' ? 0 : 1;
    updateDashEffect(clock.elapsedTime, delta);
    if (activeRef.current) {
      pipeline.postProcessing.render();
    } else {
      const autoClear = gl.autoClear;
      try {
        gl.autoClear = true;
        gl.render(scene, camera);
      } finally {
        gl.autoClear = autoClear;
      }
    }
  }, 1);

  return null;
}
