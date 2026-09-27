import { Color, MathUtils } from 'three';
import type Node from 'three/src/nodes/core/Node.js';
import { dot, Fn, mix, uniform, vec3, vec4 } from 'three/tsl';
import { emberPalette, snowGlobePalette } from '@/features/graphic/visualPalette';

const NIGHT_TINT = new Color(snowGlobePalette.timeGrading.nightTint);
const DAY_TINT = new Color(snowGlobePalette.timeGrading.dayTint);
const DAWN_TINT = new Color(snowGlobePalette.timeGrading.dawnTint);
const DUSK_TINT = new Color(snowGlobePalette.timeGrading.duskTint);
const EMBER_NIGHT_TINT = new Color(emberPalette.timeGrading.nightTint);
const EMBER_DAY_TINT = new Color(emberPalette.timeGrading.dayTint);
const EMBER_DAWN_TINT = new Color(emberPalette.timeGrading.dawnTint);
const EMBER_DUSK_TINT = new Color(emberPalette.timeGrading.duskTint);
const targetTint = new Color();

export const timeColorGradingUniforms = {
  tint: uniform(new Color(DAY_TINT)),
  exposure: uniform(1.02),
  saturation: uniform(1.01),
  contrast: uniform(1.01),
  shadowTint: uniform(0.006),
  colorWash: uniform(0),
};

export function updateTimeColorGrading(daylight: number, twilight: number, isRising: boolean, autumn = false): void {
  const twilightTint = isRising
    ? autumn ? EMBER_DAWN_TINT : DAWN_TINT
    : autumn ? EMBER_DUSK_TINT : DUSK_TINT;

  targetTint.copy(autumn ? EMBER_NIGHT_TINT : NIGHT_TINT)
    .lerp(autumn ? EMBER_DAY_TINT : DAY_TINT, daylight)
    .lerp(twilightTint, twilight * 0.52);
  timeColorGradingUniforms.tint.value.copy(targetTint);
  timeColorGradingUniforms.exposure.value = MathUtils.lerp(autumn ? 0.94 : 1.08, autumn ? 0.98 : 1.06, daylight)
    + twilight * 0.025;
  timeColorGradingUniforms.saturation.value = MathUtils.lerp(1.02, 1.04, daylight)
    + twilight * 0.12;
  timeColorGradingUniforms.contrast.value = 1.04 + twilight * 0.055;
  timeColorGradingUniforms.shadowTint.value = MathUtils.lerp(0.055, 0.004, daylight)
    + twilight * 0.006;
  const twilightWash = Math.sqrt(twilight) * 0.035;
  const nightWash = (1 - daylight) * (1 - twilight) * 0.12;
  const dayWash = daylight * (1 - twilight) * 0.015;
  timeColorGradingUniforms.colorWash.value = Math.max(twilightWash, nightWash, dayWash);
}

export function timeColorGrading(input: Node): Node {
  return Fn(() => {
    const source = input;
    const luminance = dot(source.rgb, vec3(0.2126, 0.7152, 0.0722));
    const saturated = mix(vec3(luminance), source.rgb, timeColorGradingUniforms.saturation);
    const contrasted = saturated.sub(0.5).mul(timeColorGradingUniforms.contrast).add(0.5);
    const tinted = contrasted
      .mul(timeColorGradingUniforms.tint)
      .mul(timeColorGradingUniforms.exposure)
      .add(timeColorGradingUniforms.tint.mul(timeColorGradingUniforms.shadowTint));
    const tintedLuminance = dot(tinted, vec3(0.2126, 0.7152, 0.0722));
    const washColor = vec3(tintedLuminance).mul(timeColorGradingUniforms.tint).mul(1.12);
    const graded = mix(tinted, washColor, timeColorGradingUniforms.colorWash);
    return vec4(graded.max(0), source.a);
  })();
}
