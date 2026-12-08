import type * as THREE from 'three';

export const MAX_SNOW_TRAIL_EVENTS = 32;

export interface SnowDepthProjection {
  readonly center: THREE.Vector3;
  readonly right: THREE.Vector3;
  readonly up: THREE.Vector3;
  readonly viewProjection: THREE.Matrix4;
}

export interface SnowTrailEvent {
  readonly fromWorld: THREE.Vector3;
  readonly toWorld: THREE.Vector3;
  readonly radius: number;
  readonly hardness: number;
}

export interface SnowDepthBackendConfig {
  readonly rtSize: number;
  readonly orthoHalfSize: number;
  readonly recenterRowsPerFrame: number;
}

export interface SnowDepthBackend {
  readonly preparation?: Promise<void>;
  readonly prepared?: boolean;
  readonly kind: 'webgl' | 'webgpu';
  readonly texture: THREE.Texture;
  activate(projection: SnowDepthProjection): void;
  beginRecenter(
    activeProjection: SnowDepthProjection,
    nextProjection: SnowDepthProjection,
  ): boolean;
  continueRecenter(): boolean;
  stampTrail(event: SnowTrailEvent): void;
  restoreSnow(event: SnowTrailEvent): void;
  refresh(projection: SnowDepthProjection): void;
  flush(): void;
  update?(): void;
  dispose(): void;
}

export function cloneSnowDepthProjection(
  projection: SnowDepthProjection,
): SnowDepthProjection {
  return {
    center: projection.center.clone(),
    right: projection.right.clone(),
    up: projection.up.clone(),
    viewProjection: projection.viewProjection.clone(),
  };
}
