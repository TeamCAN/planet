import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { Camera } from 'three';
import { PostProcessing, WebGPURenderer } from 'three/webgpu';
import type Node from 'three/src/nodes/core/Node.js';
import { convertToTexture, pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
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

type DisposableNode = Node & { dispose?: () => void };
type DisposableTextureNode = DisposableNode & {
  renderTarget?: { dispose: () => void };
};
type ScenePassNode = ReturnType<typeof pass>;

function updateScenePassCamera(scenePass: ScenePassNode, camera: Camera): void {
  scenePass.camera = camera;
}

interface PostProcessingManagerProps {
  mode?: 'default' | 'snowy';
  intensity?: number;
  active?: boolean;
}

export default function PostProcessingManager({
  mode = 'default',
  intensity = 1,
  active = true,
}: PostProcessingManagerProps) {
  const { gl, scene, camera: initialCamera } = useThree();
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
    const combinedTexture = convertToTexture(combinedOutput) as DisposableTextureNode;

    const bloomStrength = mode === 'snowy' ? 0.01 : 0.5;
    const bloomNode = bloom(combinedTexture, bloomStrength * intensity, 0, 0.1) as DisposableNode;
    const processedOutput = combinedTexture.add(bloomNode);
    const postProcessing = new PostProcessing(renderer, processedOutput);

    return {
      postProcessing,
      scenePass,
      dispose: () => {
        postProcessing.dispose();
        scenePass.dispose();
        bloomNode.dispose?.();
        combinedTexture.renderTarget?.dispose();
      },
    };
  });

  useEffect(() => () => pipeline.dispose(), [pipeline]);

  useFrame(({ clock, camera }, delta) => {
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
