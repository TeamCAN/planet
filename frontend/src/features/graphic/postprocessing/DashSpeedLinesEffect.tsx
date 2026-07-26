import { useFrame } from '@react-three/fiber';
import { BlendFunction, Effect } from 'postprocessing';
import { useMemo } from 'react';
import { MathUtils, Uniform } from 'three';
import dashSpeedLinesFragmentShader from '@/features/graphic/shader/glsl/dashSpeedLines.glsl';

export const dashSpeedLinesUniforms = {
  playerSpeed: new Uniform(0),
  time: new Uniform(0),
  effectStrength: new Uniform(0),
};

class DashSpeedLinesPostprocessingEffect extends Effect {
  constructor() {
    super('DashSpeedLinesEffect', dashSpeedLinesFragmentShader, {
      blendFunction: BlendFunction.SCREEN,
      uniforms: new Map([
        ['uPlayerSpeed', dashSpeedLinesUniforms.playerSpeed],
        ['uTime', dashSpeedLinesUniforms.time],
        ['uEffectStrength', dashSpeedLinesUniforms.effectStrength],
      ]),
    });
  }
}

export default function DashSpeedLinesEffect() {
  const effect = useMemo(() => new DashSpeedLinesPostprocessingEffect(), []);

  useFrame(({ clock }, delta) => {
    dashSpeedLinesUniforms.time.value = clock.elapsedTime;
    const targetStrength = dashSpeedLinesUniforms.playerSpeed.value > 10 ? 1 : 0;
    const response = targetStrength > dashSpeedLinesUniforms.effectStrength.value ? 2.5 : 6;
    dashSpeedLinesUniforms.effectStrength.value = MathUtils.damp(
      dashSpeedLinesUniforms.effectStrength.value,
      targetStrength,
      response,
      delta,
    );
  });

  return <primitive object={effect} dispose={null} />;
}
