import type Node from 'three/src/nodes/core/Node.js';
import {
  convertToTexture,
  dot,
  floor,
  fract,
  Fn,
  If,
  max,
  mix,
  screenSize,
  screenUV,
  smoothstep,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { toonUniforms } from './toonUniforms';

export function toonOutline(input: Node): Node {
  const inputTexture = convertToTexture(input);

  return Fn(() => {
    const source = inputTexture.sample(screenUV);
    const output = source.toVar();
    If(toonUniforms.enabled.greaterThan(0.5), () => {
      const luminance = dot(source.rgb, vec3(0.2126, 0.7152, 0.0722));
      const bandCount = toonUniforms.bands.max(2);
      const scaledLight = luminance.clamp(0, 1).mul(bandCount.sub(1));
      const band = floor(scaledLight);
      const transition = smoothstep(
        toonUniforms.softness.negate().add(0.5),
        toonUniforms.softness.add(0.5),
        fract(scaledLight),
      );
      const quantized = band.add(transition).div(bandCount.sub(1));
      const toonColor = source.rgb.mul(quantized.div(luminance.max(0.0001)));
      output.assign(vec4(toonColor, source.a));

      If(toonUniforms.outlineEnabled.greaterThan(0.5), () => {
        const offset = toonUniforms.outlineThickness.div(screenSize.max(1));
        const left = inputTexture.sample(screenUV.sub(vec2(offset.x, 0))).rgb;
        const right = inputTexture.sample(screenUV.add(vec2(offset.x, 0))).rgb;
        const down = inputTexture.sample(screenUV.sub(vec2(0, offset.y))).rgb;
        const up = inputTexture.sample(screenUV.add(vec2(0, offset.y))).rgb;
        const luma = vec3(0.2126, 0.7152, 0.0722);
        const luminanceEdge = dot(right, luma).sub(dot(left, luma)).abs()
          .add(dot(up, luma).sub(dot(down, luma)).abs());
        const colorEdge = right.sub(left).length().add(up.sub(down).length());
        const edge = max(luminanceEdge, colorEdge.mul(0.32));
        const mask = smoothstep(
          toonUniforms.outlineThreshold,
          toonUniforms.outlineThreshold.mul(1.8),
          edge,
        ).mul(toonUniforms.outlineStrength);
        output.assign(vec4(mix(toonColor, toonUniforms.outlineColor, mask), source.a));
      });
    });
    return output;
  })();
}
