import type Node from 'three/src/nodes/core/Node.js';
import { convertToTexture, Fn, If, mix, screenSize, screenUV, smoothstep, vec2, vec4 } from 'three/tsl';
import { dashSpeedLinesUniforms } from '@/features/graphic/postprocessing/DashSpeedLinesEffect';

export function dashRadialBlur(input: Node): Node {
  const inputTexture = convertToTexture(input);

  return Fn(() => {
    const speedStrength = smoothstep(10, 22, dashSpeedLinesUniforms.playerSpeed)
      .mul(dashSpeedLinesUniforms.effectStrength);
    const fromCenter = screenUV.sub(vec2(0.5));
    const aspect = screenSize.x.div(screenSize.y.max(1));
    const radius = fromCenter.mul(vec2(aspect, 1)).length();
    const outerMask = smoothstep(0.12, 0.22, radius);
    const sampleStep = fromCenter.mul(speedStrength).mul(outerMask).mul(0.018);
    const source = inputTexture.sample(screenUV);
    const output = source.toVar();
    const blurAmount = speedStrength.mul(outerMask).mul(0.88);
    If(blurAmount.greaterThan(0.001), () => {
      const blurred = source.mul(0.22)
        .add(inputTexture.sample(screenUV.sub(sampleStep.mul(0.35))).mul(0.20))
        .add(inputTexture.sample(screenUV.sub(sampleStep.mul(0.75))).mul(0.18))
        .add(inputTexture.sample(screenUV.sub(sampleStep.mul(1.20))).mul(0.16))
        .add(inputTexture.sample(screenUV.sub(sampleStep.mul(1.70))).mul(0.13))
        .add(inputTexture.sample(screenUV.sub(sampleStep.mul(2.25))).mul(0.11));
      output.assign(vec4(mix(source, blurred, blurAmount)));
    });
    return output;
  })();
}
