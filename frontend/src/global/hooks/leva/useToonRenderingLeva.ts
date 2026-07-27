import { useControls } from 'leva';

export function useToonRenderingLeva() {
  return useControls('Toon rendering', {
    enabled: false,
    bands: { value: 4, min: 2, max: 8, step: 1 },
    softness: { value: 0.3, min: 0, max: 0.3, step: 0.01 },
    outline: true,
    outlineColor: '#17202b',
    outlineStrength: { value: 1, min: 0, max: 1, step: 0.01 },
    outlineThreshold: { value: 0.05, min: 0.02, max: 0.5, step: 0.01 },
    outlineThickness: { value: 1.15, min: 0.5, max: 3, step: 0.05 },
  }, {
    collapsed: true,
  });
}
