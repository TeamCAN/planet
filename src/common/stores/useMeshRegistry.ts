import { create } from 'zustand';
import type { MeshRegistryState } from '@/common/defs/interface/MeshRegistryState';

export const useMeshRegistry = create<MeshRegistryState>((_set, get) => ({
  meshMap: new Map(),
  registerMesh: (id: number, mesh) => {
    get().meshMap.set(id, mesh as any);
  },
  unregisterMesh: (id: number) => {
    get().meshMap.delete(id);
  },
})); 