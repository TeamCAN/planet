import { trait } from 'koota';
import type * as THREE from 'three';

export type CullingInsideBehavior = 'hide' | 'show';

interface CullingObjectTargetBase {
  readonly kind: 'object';
  readonly object: THREE.Object3D;
  readonly coordinateRoot: THREE.Object3D;
  readonly occluderRadius: number;
  readonly insideBehavior: CullingInsideBehavior;
  readonly localOccludeePoint: THREE.Vector3;
  readonly isEnabled: () => boolean;
}

export interface StaticCullingObjectTarget extends CullingObjectTargetBase {
  readonly transformMode: 'static';
}

export interface TransformTrackedCullingObjectTarget extends CullingObjectTargetBase {
  readonly transformMode: 'tracked';
  readonly localBoundsPoints: readonly THREE.Vector3[];
  readonly transformedBoundsPoints: THREE.Vector3[];
  readonly lastRelativeMatrix: THREE.Matrix4;
}

export type CullingObjectTarget =
  | StaticCullingObjectTarget
  | TransformTrackedCullingObjectTarget;

export interface CullingInstance {
  readonly matrix: THREE.Matrix4;
  readonly localOccludeePoint: THREE.Vector3;
}

export interface CullingInstancedTarget {
  readonly kind: 'instanced';
  readonly objects: readonly THREE.InstancedMesh[];
  readonly coordinateRoot: THREE.Object3D;
  readonly occluderRadius: number;
  readonly insideBehavior: CullingInsideBehavior;
  readonly instances: readonly CullingInstance[];
  readonly isEnabled: () => boolean;
  readonly lastCameraPosition: THREE.Vector3;
  lastEnabled: boolean | undefined;
  visibleIndices: number[];
}

export type CullingTarget = CullingObjectTarget | CullingInstancedTarget;

export const Cullable = trait(() => null as unknown as CullingTarget);
