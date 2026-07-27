import { useMemo } from 'react';
import { BlendFunction, Effect } from 'postprocessing';
import type { Uniform } from 'three';
import toonOutlineShader from '@/features/graphic/shader/glsl/toonOutline.glsl';
import { toonUniforms } from './toonUniforms';

class ToonOutlinePostprocessingEffect extends Effect {
  constructor() {
    super('ToonOutlineEffect', toonOutlineShader, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, Uniform>([
        ['uOutlineColor', toonUniforms.outlineColor],
        ['uOutlineStrength', toonUniforms.outlineStrength],
        ['uOutlineThreshold', toonUniforms.outlineThreshold],
        ['uOutlineThickness', toonUniforms.outlineThickness],
      ]),
    });
  }
}

export default function ToonOutlineEffect() {
  const effect = useMemo(() => new ToonOutlinePostprocessingEffect(), []);
  return <primitive object={effect} dispose={null} />;
}
