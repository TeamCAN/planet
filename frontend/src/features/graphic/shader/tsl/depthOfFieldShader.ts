import type Node from 'three/src/nodes/core/Node.js';
import { uniform } from 'three/tsl';
import { cameraSettings } from '@/features/camera/constants';
import { snowballSettings } from '@/features/snowball/constants';
import { optimizedDepthOfField } from './optimizedDepthOfField';

const DEFAULT_FOCUS_DISTANCE =
  cameraSettings.initialDistance
  + snowballSettings.initialRadius * cameraSettings.radiusDistanceMultiplier;

export const depthOfFieldUniforms = {
  enabled: uniform(1),
  focusDistance: uniform(DEFAULT_FOCUS_DISTANCE),
  focalLength: uniform(300),
  bokehScale: uniform(2.5),
};

export function depthOfField(input: Node, viewZ: Node): Node {
  return optimizedDepthOfField(
    input,
    viewZ,
    depthOfFieldUniforms.focusDistance,
    depthOfFieldUniforms.focalLength,
    depthOfFieldUniforms.bokehScale,
    depthOfFieldUniforms.enabled,
  );
}
