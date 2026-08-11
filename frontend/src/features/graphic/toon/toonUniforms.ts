import { Color } from 'three';
import { uniform } from 'three/tsl';

export const toonUniforms = {
  enabled: uniform(0),
  bands: uniform(4),
  softness: uniform(0.3),
  outlineEnabled: uniform(1),
  outlineColor: uniform(new Color('#17202b')),
  outlineStrength: uniform(0.72),
  outlineThreshold: uniform(0.12),
  outlineThickness: uniform(1.15),
};
