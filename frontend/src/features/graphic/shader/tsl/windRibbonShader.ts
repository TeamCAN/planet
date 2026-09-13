import type Node from 'three/src/nodes/core/Node.js';
import {
  attribute,
  cameraProjectionMatrix,
  color,
  mix,
  modelViewMatrix,
  smoothstep,
  time,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';

export interface WindRibbonShader {
  vertexNode: Node;
  colorNode: Node;
  opacityNode: Node;
}

const HEAD_TRAVEL_RATE = 1.52;
const TAIL_START_DELAY = 0.45;
const TAIL_TRAVEL_RATE = 1 / (1 - TAIL_START_DELAY);
const MIN_RIBBON_HALF_WIDTH = 0.038;

export function createWindRibbonShader(
  lifecycleProgress: Node,
  shapeVariation: Node,
): WindRibbonShader {
  const shape0 = attribute('windShape0', 'vec4');
  const shape1 = attribute('windShape1', 'vec4');
  const progressAttribute = shape0.x;
  const sideAttribute = shape0.y;
  const phaseAttribute = shape0.z;
  const lengthAttribute = shape0.w;
  const heightAttribute = shape1.x;
  const lateralAttribute = shape1.y;
  const bendAttribute = shape1.z;
  const widthAttribute = shape1.w;

  const centeredProgress = progressAttribute.sub(0.5);
  const scaledLength = lengthAttribute.mul(shapeVariation.x);
  const scaledBend = bendAttribute.mul(shapeVariation.y);
  const wavePhase = progressAttribute.mul(Math.PI * 2)
    .add(phaseAttribute)
    .add(shapeVariation.w);
  const center = vec3(
    lateralAttribute.add(wavePhase.mul(0.72).sin().mul(scaledBend)),
    heightAttribute
      .add(wavePhase.sin().mul(scaledBend).mul(0.52))
      .add(centeredProgress.mul(centeredProgress).mul(scaledBend).mul(0.8)),
    centeredProgress.mul(scaledLength),
  );

  const waveDerivative = Math.PI * 2;
  const tangent = vec3(
    wavePhase.mul(0.72).cos().mul(scaledBend).mul(waveDerivative),
    wavePhase.cos().mul(scaledBend).mul(0.52 * waveDerivative)
      .add(centeredProgress.mul(scaledBend).mul(1.6)),
    scaledLength,
  );
  const viewCenter = modelViewMatrix.mul(vec4(center, 1));
  const viewTangent = modelViewMatrix.mul(vec4(tangent, 0)).xy;
  const perpendicular = vec2(viewTangent.y.negate(), viewTangent.x)
    .div(viewTangent.length().max(0.0001));
  const fixedEndTaper = smoothstep(0, 0.12, progressAttribute)
    .mul(smoothstep(0.72, 1, progressAttribute).oneMinus());

  const vertexLifecycle = lifecycleProgress.clamp(0, 1);
  const vertexHead = vertexLifecycle.mul(HEAD_TRAVEL_RATE).clamp(0, 1);
  const vertexTail = vertexLifecycle.sub(TAIL_START_DELAY).mul(TAIL_TRAVEL_RATE).clamp(0, 1);
  const movingHeadTaper = smoothstep(0, 0.1, vertexHead.sub(progressAttribute));
  const movingTailTaper = smoothstep(0, 0.1, progressAttribute.sub(vertexTail));
  const vertexTaper = fixedEndTaper.mul(movingHeadTaper).mul(movingTailTaper);
  const effectiveWidth = widthAttribute.mul(shapeVariation.z).max(MIN_RIBBON_HALF_WIDTH);
  const ribbonOffset = perpendicular.mul(sideAttribute).mul(effectiveWidth).mul(vertexTaper);
  const viewOffset = vec4(ribbonOffset.x, ribbonOffset.y, 0, 0);
  const vertexNode = cameraProjectionMatrix.mul(viewCenter.add(viewOffset));

  const progress = varying(progressAttribute);
  const side = varying(sideAttribute);
  const phase = varying(phaseAttribute);
  const edge = smoothstep(0.42, 1, side.abs()).oneMinus();
  const startTaper = smoothstep(0, 0.16, progress);
  const endTaper = smoothstep(0.68, 1, progress).oneMinus();
  const taper = startTaper.mul(endTaper);

  const lifecycle = lifecycleProgress.clamp(0, 1);
  const head = lifecycle.mul(HEAD_TRAVEL_RATE).clamp(0, 1);
  const tail = lifecycle.sub(TAIL_START_DELAY).mul(TAIL_TRAVEL_RATE).clamp(0, 1);
  const headFade = smoothstep(progress, progress.add(0.08), head);
  const tailFade = smoothstep(tail.sub(0.5), tail, progress);
  const lifecycleOpacity = headFade.mul(tailFade);

  const flow = progress.mul(8.5).sub(time.mul(2.8)).add(phase).add(shapeVariation.w);
  const broadPulse = flow.sin().mul(0.5).add(0.5);
  const finePulse = flow.mul(2.13).add(phase.mul(1.7)).sin().mul(0.5).add(0.5);
  const pulse = smoothstep(0.18, 0.94, broadPulse.mul(0.76).add(finePulse.mul(0.24)));

  const glowAmount = pulse.mul(0.72).add(0.28);
  const colorNode = mix(
    color('#3478ff'),
    color('#b9e5ff'),
    glowAmount,
  );
  const opacityNode = edge
    .mul(taper)
    .mul(lifecycleOpacity)
    .mul(1.2);

  return { vertexNode, colorNode, opacityNode };
}
