import { Color, type ColorRepresentation } from 'three';
import { color, float, max, mx_noise_float, mx_worley_noise_vec2, positionLocal, uniform } from 'three/tsl';

interface SnowballCrackShaderParams {
  crackColor?: ColorRepresentation;
  glowColor?: ColorRepresentation;
  cellScale?: number;
}

/**
 * 균열 스택에 따라 눈덩이 표면에 금이 번지는 셰이더.
 *
 * Worley 노이즈의 F2 - F1이 셀 경계에서 0에 가까워지는 걸 금으로 쓴다. 저주파 노이즈로 금이
 * 드러나는 영역을 가려 level이 오를수록 표면을 덮어 가고, 높은 단계에서는 잔금과 틈새 빛이 더해진다.
 * 좌표는 로컬 위치의 방향이라 눈덩이 크기와 무관하고, 굴러가는 메시와 함께 돈다.
 */
export function createSnowballCrackShader({
  crackColor = '#4f6478',
  glowColor = '#7fd4ff',
  cellScale = 3.2,
}: SnowballCrackShaderParams = {}) {
  // 0~1. 0이면 균열 없음, 1이면 깨지기 직전.
  const level = uniform(0);
  const direction = positionLocal.normalize();

  const crackLine = (scale: number, baseWidth: number) => {
    const cells = mx_worley_noise_vec2(direction.mul(scale));
    const edge = cells.y.sub(cells.x);
    const width = level.mul(baseWidth * 3).add(baseWidth);
    return float(1).sub(edge.smoothstep(width.mul(0.3), width));
  };

  const reveal = mx_noise_float(direction.mul(1.7)).mul(0.5).add(0.5);
  const coverage = level.mul(1.2).sub(reveal).mul(6).clamp(0, 1);
  const mainCracks = crackLine(cellScale, 0.03);
  const fineCracks = crackLine(cellScale * 2.6, 0.015).mul(level.sub(0.45).mul(2).clamp(0, 1));
  const amount = max(mainCracks, fineCracks.mul(0.7)).mul(coverage).mul(level.greaterThan(0.001).select(1, 0));

  return {
    uniforms: { level },
    amount,
    crackColor: color(new Color(crackColor)),
    emissiveNode: color(new Color(glowColor)).mul(amount.mul(level.mul(level)).mul(0.9)),
  };
}
