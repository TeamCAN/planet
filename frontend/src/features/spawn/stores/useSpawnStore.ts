import { create } from 'zustand';

interface SpawnState {
  respawnRequestId: number;
  colliderAnchor: [number, number, number] | null;
  setColliderAnchor: (anchor: [number, number, number] | null) => void;
  physicsAnchor: [number, number, number];
  landingDirection: [number, number, number] | null;
  landingPosition: [number, number, number] | null;
  landingPlanId: number;
  setLandingPlan: (plan: { direction: [number, number, number]; position: [number, number, number] }) => void;
  clearLandingPlan: () => void;
  landingCamera: {
    position: [number, number, number];
    lookAt: [number, number, number];
    up: [number, number, number];
  } | null;
  requestRespawn: () => void;
  setPhysicsAnchor: (anchor: [number, number, number]) => void;
  setLandingDirection: (direction: [number, number, number]) => void;
  setLandingPosition: (position: [number, number, number]) => void;
  setLandingCamera: (camera: SpawnState['landingCamera']) => void;
  consumeLandingDirection: () => [number, number, number] | null;
  consumeLandingPosition: () => [number, number, number] | null;
}

export const useSpawnStore = create<SpawnState>((set, get) => ({
  respawnRequestId: 0,
  colliderAnchor: null,
  setColliderAnchor: (colliderAnchor) => set({ colliderAnchor }),
  physicsAnchor: [0, 1, 0],
  landingDirection: null,
  landingPosition: null,
  landingPlanId: 0,
  setLandingPlan: ({ direction, position }) => set((state) => ({
    landingPlanId: state.landingPlanId + 1,
    landingDirection: direction,
    landingPosition: position,
    physicsAnchor: direction,
    landingCamera: null,
  })),
  clearLandingPlan: () => set({ landingDirection: null, landingPosition: null, landingCamera: null }),
  landingCamera: null,
  requestRespawn: () => set((state) => ({ respawnRequestId: state.respawnRequestId + 1 })),
  setPhysicsAnchor: (physicsAnchor) => set({ physicsAnchor }),
  setLandingDirection: (landingDirection) => set({ landingDirection }),
  setLandingPosition: (landingPosition) => set({ landingPosition }),
  setLandingCamera: (landingCamera) => set({ landingCamera }),
  consumeLandingDirection: () => {
    const direction = get().landingDirection;
    set({ landingDirection: null });
    return direction;
  },
  consumeLandingPosition: () => {
    const position = get().landingPosition;
    set({ landingPosition: null });
    return position;
  },
}));
