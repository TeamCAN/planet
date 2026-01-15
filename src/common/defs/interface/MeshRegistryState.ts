import * as THREE from 'three';

export interface MeshRegistryState {
  meshMap: Map<number, THREE.Mesh>;
  registerMesh: (id: number, mesh: THREE.Object3D) => void;
  unregisterMesh: (id: number) => void;
}