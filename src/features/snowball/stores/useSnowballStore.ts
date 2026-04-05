import { create } from "zustand";

export interface SnowballData {
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number };
    radius: number;
}

interface SnowballState {
    radius: number; // 로컬 플레이어 반지름 (카메라 거리 계산용)
    setRadius: (radius: number) => void;
    snowballs: Record<string, SnowballData>;
    updateSnowball: (peerId: string, data: SnowballData) => void;
    removeSnowball: (peerId: string) => void;
    movementSpeed: number;
    isAccelerating: boolean;
    isDecelerating: boolean;
    isColliding: boolean;
    currentVelocity: number;
    lastDamage: number;
    kineticEnergy: number;
    setPhysicsState: (isAccelerating: boolean, isDecelerating: boolean) => void;
    setMovementSpeed: (speed: number) => void;
    setIsColliding: (isColliding: boolean) => void;
    setCurrentVelocity: (velocity: number) => void;
    setLastDamage: (damage: number) => void;
    setKineticEnergy: (energy: number) => void;
}

export const useSnowballStore = create<SnowballState>((set) => ({
    radius: 0.5,
    movementSpeed: 10,
    isAccelerating: false,
    isDecelerating: false,
    isColliding: false,
    currentVelocity: 0,
    lastDamage: 0,
    kineticEnergy: 0,
    setRadius: (radius) => set({ radius }),
    snowballs: {},
    updateSnowball: (peerId, data) => set((state) => ({
        snowballs: { ...state.snowballs, [peerId]: data }
    })),
    removeSnowball: (peerId) => set((state) => {
        const newSnowballs = { ...state.snowballs };
        delete newSnowballs[peerId];
        return { snowballs: newSnowballs };
    }),
    setPhysicsState: (isAccelerating, isDecelerating) => set({ isAccelerating, isDecelerating }),
    setMovementSpeed: (speed) => set({ movementSpeed: speed }),
    setIsColliding: (isColliding) => set({ isColliding }),
    setCurrentVelocity: (velocity) => set({ currentVelocity: velocity }),
    setLastDamage: (damage) => set({ lastDamage: damage }),
    setKineticEnergy: (energy) => set({ kineticEnergy: energy }),
}));
