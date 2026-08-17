import { createContext, useContext } from 'react';
import type * as THREE from 'three';

export interface GpuPreparationMesh {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export interface GpuPreparationTask {
  id: number;
  label: string;
  meshes: readonly GpuPreparationMesh[];
  prepare?: () => Promise<void>;
  reveal: () => void;
}

export type RegisterGpuPreparationTask = (
  task: Omit<GpuPreparationTask, 'id'>,
) => () => void;

export const GpuPreparationRegisterContext = createContext<RegisterGpuPreparationTask | null>(null);
export const GpuPreparationTasksContext = createContext<readonly GpuPreparationTask[]>([]);

export function useGpuPreparationRegistration(): RegisterGpuPreparationTask | null {
  return useContext(GpuPreparationRegisterContext);
}

export function useGpuPreparationTasks(): readonly GpuPreparationTask[] {
  return useContext(GpuPreparationTasksContext);
}
