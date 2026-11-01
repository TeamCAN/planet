import type { Camera } from 'three';
import { WATER_DEPTH_EXCLUDED_LAYER, VEGETATION_RENDER_LAYER } from '@/features/planet/renderLayers';

export const NEAR_SHADOW_ONLY_LAYER = 30;
export const SHADOW_ONLY_LAYER = 31;

export function applyShadowCasterLayers(camera: Camera, cascade: number, vegetationCascades = Infinity) {
  camera.layers.enable(WATER_DEPTH_EXCLUDED_LAYER);
  if (cascade < vegetationCascades) camera.layers.enable(SHADOW_ONLY_LAYER);
  else camera.layers.disable(SHADOW_ONLY_LAYER);
  if (cascade < Math.min(2, vegetationCascades)) camera.layers.enable(VEGETATION_RENDER_LAYER);
  else camera.layers.disable(VEGETATION_RENDER_LAYER);
  if (cascade === 0) camera.layers.enable(NEAR_SHADOW_ONLY_LAYER);
  else camera.layers.disable(NEAR_SHADOW_ONLY_LAYER);
}
