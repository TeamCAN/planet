import { Color, Uniform } from 'three';

export const toonUniforms = {
  enabled: new Uniform(1),
  bands: new Uniform(4),
  softness: new Uniform(0.08),
  outlineColor: new Uniform(new Color('#17202b')),
  outlineStrength: new Uniform(0.72),
  outlineThreshold: new Uniform(0.12),
  outlineThickness: new Uniform(1.15),
};
