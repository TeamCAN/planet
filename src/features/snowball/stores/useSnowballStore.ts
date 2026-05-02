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
    setPhysicsUpdate: (data: {
        isAccelerating?: boolean;
        isDecelerating?: boolean;
        isColliding?: boolean;
        currentVelocity?: number;
        kineticEnergy?: number;
        lastDamage?: number;
    }) => void;
}

export const useSnowballStore = create<SnowballState>((set) => ({
    radius: 0.5,
    movementSpeed: 5,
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
    setPhysicsState: (isAccelerating, isDecelerating) => set((s) => 
        (s.isAccelerating === isAccelerating && s.isDecelerating === isDecelerating) ? s : { isAccelerating, isDecelerating }),
    setMovementSpeed: (speed) => set((s) => (s.movementSpeed === speed) ? s : { movementSpeed: speed }),
    setIsColliding: (isColliding) => set((s) => (s.isColliding === isColliding) ? s : { isColliding }),
    setCurrentVelocity: (velocity) => set((s) => (s.currentVelocity === velocity) ? s : { currentVelocity: velocity }),
    setLastDamage: (damage) => set((s) => (s.lastDamage === damage) ? s : { lastDamage: damage }),
    setKineticEnergy: (energy) => set((s) => (s.kineticEnergy === energy) ? s : { kineticEnergy: energy }),
    setPhysicsUpdate: (data) => set((s) => {
        let changed = false;
        const newState = { ...s };
        
        for (const key in data) {
            const k = key as keyof typeof data;
            if (data[k] !== undefined && s[k as keyof SnowballState] !== data[k]) {
                (newState as any)[k] = data[k];
                changed = true;
            }
        }
        
        return changed ? newState : s;
    }),
}));
