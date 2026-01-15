import { create } from 'zustand';
import { RigidBody } from '@dimforge/rapier3d';
import type { PhysicsRegistryState } from '@/common/defs/interface/PhysicsRegistryState.ts';

export const usePhysicsRegistry = create<PhysicsRegistryState>((_set, get) => ({
  bodyMap: new Map(),
  
  registerBody: (entityId: number, body: RigidBody) => {
    get().bodyMap.set(entityId, body);
  },
  unregisterBody: (entityId: number) => {
    get().bodyMap.delete(entityId);
  },
  getBody: (entityId: number) => {
    return get().bodyMap.get(entityId);
  },
}));