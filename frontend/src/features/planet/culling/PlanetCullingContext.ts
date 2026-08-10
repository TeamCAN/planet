import { createContext } from 'react';
import type * as THREE from 'three';

export interface PlanetCullingContextValue {
  readonly coordinateRoot: THREE.Object3D | null;
  readonly occluderRadius: number;
}

export const PlanetCullingContext = createContext<PlanetCullingContextValue | null>(null);
