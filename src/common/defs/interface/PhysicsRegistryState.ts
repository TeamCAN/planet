import { RigidBody } from '@dimforge/rapier3d';

export interface PhysicsRegistryState {
    bodyMap: Map<number, RigidBody>;
    
    registerBody: (entityId: number, body: RigidBody) => void;
    unregisterBody: (entityId: number) => void;
    getBody: (entityId: number) => RigidBody | undefined;
}