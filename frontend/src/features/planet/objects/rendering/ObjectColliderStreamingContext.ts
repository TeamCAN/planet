import { createContext, useContext } from 'react';
import type { ColliderDesc } from '@dimforge/rapier3d-compat';
import type { ColliderPosition } from './objectColliderStream';

export interface ObjectColliderDefinition {
  /** Placement id; only colliders with an id can be broken by a large snowball. */
  readonly id?: string;
  readonly position: ColliderPosition;
  readonly radius: number;
  readonly descriptor: () => ColliderDesc;
}

export type RegisterObjectColliders = (definitions: readonly ObjectColliderDefinition[]) => () => void;
export const ObjectColliderRegistrationContext = createContext<RegisterObjectColliders | null>(null);
export const ObjectCollidersReadyContext = createContext(true);
export const useObjectColliderRegistration = () => useContext(ObjectColliderRegistrationContext);
export const useObjectCollidersReady = () => useContext(ObjectCollidersReadyContext);
