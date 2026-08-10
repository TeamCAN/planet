import type Node from 'three/src/nodes/core/Node.js';
import {
  convertToTexture,
  Fn,
  If,
  mix,
  screenSize,
  screenUV,
  smoothstep,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';

const SAMPLE_OFFSETS = [
  [0.5, 0],
  [-0.5, 0],
  [0, 0.5],
  [0, -0.5],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.707, 0.707],
  [-0.707, 0.707],
  [0.707, -0.707],
  [-0.707, -0.707],
] as const;

export function optimizedDepthOfField(
  input: Node,
  viewZ: Node,
  focusDistance: Node,
  focalLength: Node,
  bokehScale: Node,
  enabled: Node,
): Node {
  const inputTexture = convertToTexture(input);
  const viewZTexture = convertToTexture(viewZ);

  return Fn(() => {
    const source = inputTexture.sample(screenUV);
    const output = vec4(source).toVar();
    const distance = viewZTexture.sample(screenUV).r.abs();
    const farDistance = distance.sub(focusDistance).max(0);
    const circleOfConfusion = smoothstep(0, focalLength, farDistance)
      .mul(enabled);

    If(circleOfConfusion.greaterThan(0.001), () => {
      const radius = vec2(1).div(screenSize.max(1))
        .mul(bokehScale)
        .mul(circleOfConfusion);
      const blurred = vec3(source.rgb).toVar();

      for (const [offsetX, offsetY] of SAMPLE_OFFSETS) {
        const offset = radius.mul(vec2(offsetX, offsetY));
        blurred.addAssign(inputTexture.sample(screenUV.add(offset)).rgb);
      }

      blurred.divAssign(SAMPLE_OFFSETS.length + 1);
      output.rgb.assign(mix(source.rgb, blurred, circleOfConfusion));
    });

    return output;
  })();
}
