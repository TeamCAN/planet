import { BlendFunction, Effect } from 'postprocessing';
import { useMemo } from 'react';
import dashRadialBlurFragmentShader from '@/features/graphic/shader/glsl/dashRadialBlur.glsl';
import { dashSpeedLinesUniforms } from '@/features/graphic/postprocessing/DashSpeedLinesEffect';

class DashRadialBlurPostprocessingEffect extends Effect {
  constructor() {
    super('DashRadialBlurEffect', dashRadialBlurFragmentShader, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map([
        ['uPlayerSpeed', dashSpeedLinesUniforms.playerSpeed],
        ['uEffectStrength', dashSpeedLinesUniforms.effectStrength],
      ]),
    });
  }
}

export default function DashRadialBlurEffect() {
  const effect = useMemo(() => new DashRadialBlurPostprocessingEffect(), []);

  return <primitive object={effect} dispose={null} />;
}
