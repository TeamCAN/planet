import { useControls } from 'leva';
import { toonUniforms } from '@/features/graphic/toon/toonUniforms';

export function useToonRenderingLeva() {
  useControls('Toon rendering', {
    enabled: {
      value: false,
      onChange: (value: boolean) => { toonUniforms.enabled.value = value ? 1 : 0; },
    },
    bands: {
      value: 4,
      min: 2,
      max: 8,
      step: 1,
      onChange: (value: number) => { toonUniforms.bands.value = value; },
    },
    softness: {
      value: 0.3,
      min: 0,
      max: 0.3,
      step: 0.01,
      onChange: (value: number) => { toonUniforms.softness.value = value; },
    },
    outline: {
      value: true,
      onChange: (value: boolean) => { toonUniforms.outlineEnabled.value = value ? 1 : 0; },
    },
    outlineColor: {
      value: '#17202b',
      onChange: (value: string) => { toonUniforms.outlineColor.value.set(value); },
    },
    outlineStrength: {
      value: 1,
      min: 0,
      max: 1,
      step: 0.01,
      onChange: (value: number) => { toonUniforms.outlineStrength.value = value; },
    },
    outlineThreshold: {
      value: 0.05,
      min: 0.02,
      max: 0.5,
      step: 0.01,
      onChange: (value: number) => { toonUniforms.outlineThreshold.value = value; },
    },
    outlineThickness: {
      value: 1.15,
      min: 0.5,
      max: 3,
      step: 0.05,
      onChange: (value: number) => { toonUniforms.outlineThickness.value = value; },
    },
  }, {
    collapsed: true,
  });
}
