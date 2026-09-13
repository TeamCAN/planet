export type GraphicsPresetId = 'low' | 'medium' | 'high';
export type ShadowMapSize = 512 | 1024 | 2048 | 4096;

export interface GraphicsValues {
  resolution: { renderScale: number; maxDpr: number };
  particles: { density: number };
  shadows: {
    enabled: boolean;
    cascades: 1 | 2 | 3;
    mapSizes: [ShadowMapSize, ShadowMapSize, ShadowMapSize];
    maxDistance: number;
  };
  postprocessing: {
    enabled: boolean;
    dofEnabled: boolean;
    radialBlurEnabled: boolean;
    speedLinesEnabled: boolean;
  };
  water: { depthEnabled: boolean; depthScale: number };
}

export interface GraphicsSnapshot {
  schemaVersion: 1;
  values: GraphicsValues;
}

export type GraphicsSnapshots = Record<GraphicsPresetId, GraphicsSnapshot>;
export type GraphicsPatch = { [K in keyof GraphicsValues]?: Partial<GraphicsValues[K]> };

export interface GraphicsEnvironment {
  backend: 'webgpu' | 'webgl2';
  deviceDpr: number;
  maxTextureSize: number | null;
  width: number;
  height: number;
  postprocessingDisabled: boolean;
  scope: 'game' | 'menu';
}

export interface EffectiveGraphics {
  values: GraphicsValues;
  backend: GraphicsEnvironment['backend'];
  scope: GraphicsEnvironment['scope'];
  dpr: number;
  waterSize: [number, number];
  shadowRange: 'csmMaxFar' | 'fallbackHalfSize';
  reasons: string[];
}
