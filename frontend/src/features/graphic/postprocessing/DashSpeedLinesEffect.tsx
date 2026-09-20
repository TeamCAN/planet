import { MathUtils } from 'three';
import type Node from 'three/src/nodes/core/Node.js';
import {
  atan,
  convertToTexture,
  floor,
  Fn,
  fract,
  hash,
  If,
  min,
  screenSize,
  screenUV,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';

export const dashSpeedLinesUniforms = {
  playerSpeed: uniform(0),
  time: uniform(0),
  effectStrength: uniform(0),
};

export function updateDashEffect(elapsedTime: number, delta: number, active = true): void {
  dashSpeedLinesUniforms.time.value = elapsedTime;
  if (!active) {
    dashSpeedLinesUniforms.effectStrength.value = 0;
    return;
  }
  const targetStrength = dashSpeedLinesUniforms.playerSpeed.value > 10 ? 1 : 0;
  const response = targetStrength > dashSpeedLinesUniforms.effectStrength.value ? 2.5 : 6;
  dashSpeedLinesUniforms.effectStrength.value = MathUtils.damp(
    dashSpeedLinesUniforms.effectStrength.value,
    targetStrength,
    response,
    delta,
  );
}

export function dashSpeedLines(input: Node): Node {
  const inputTexture = convertToTexture(input);

  return Fn(() => {
    const speedStrength = smoothstep(10, 22, dashSpeedLinesUniforms.playerSpeed);
    const source = inputTexture.sample(screenUV);
    const output = source.toVar();
    const activeStrength = speedStrength.mul(dashSpeedLinesUniforms.effectStrength);
    If(activeStrength.greaterThan(0.001), () => {
      const aspect = screenSize.x.div(screenSize.y.max(1));
      const centeredUv = screenUV.sub(vec2(0.5)).mul(vec2(aspect, 1));
      const radius = centeredUv.length();
      const angle = atan(centeredUv.y, centeredUv.x);
      const direction = centeredUv.add(0.00001).normalize().abs();
      const boundaryRadius = min(
        aspect.mul(0.5).div(direction.x.max(0.00001)),
        direction.y.max(0.00001).reciprocal().mul(0.5),
      );
      const normalizedRadius = radius.div(boundaryRadius);
      const angularCoordinate = angle.add(Math.PI).div(Math.PI * 2).mul(144);
      const lineIndex = floor(angularCoordinate);
      const distanceFromLine = fract(angularCoordinate).sub(0.5).abs();
      const lineNoise = hash(lineIndex);
      const nextLineNoise = hash(lineIndex.add(19));
      const thinLine = smoothstep(0.015, 0.10, distanceFromLine).oneMinus();
      const lineShape = lineNoise.pow(5).mul(thinLine);
      const radialPulse = radius.mul(42)
        .sub(dashSpeedLinesUniforms.time.mul(nextLineNoise.mul(9).add(13)))
        .sin()
        .mul(0.45)
        .add(0.55);
      const pulseMask = smoothstep(0.15, 1, radialPulse);
      const outerMask = smoothstep(0.80, 0.94, normalizedRadius);
      const edgeFade = smoothstep(0.98, 1.02, normalizedRadius).oneMinus();
      const alpha = lineShape.mul(pulseMask).mul(outerMask).mul(edgeFade)
        .mul(activeStrength)
        .mul(0.15)
        .clamp(0, 1);
      const lineColor = vec3(0.72, 0.92, 1).mul(lineNoise.add(1.2)).mul(alpha);
      output.assign(vec4(source.rgb.add(lineColor), source.a));
    });
    return output;
  })();
}
