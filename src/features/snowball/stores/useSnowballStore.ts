import { create } from "zustand";

interface SnowballState {
    radius: number;
    movementSpeed: number;
    isAccelerating: boolean;
    isDecelerating: boolean;
    isColliding: boolean;
    currentVelocity: number;
    setRadius: (radius: number) => void;
    setPhysicsState: (isAccelerating: boolean, isDecelerating: boolean) => void;
    setMovementSpeed: (speed: number) => void;
    setIsColliding: (isColliding: boolean) => void;
    setCurrentVelocity: (velocity: number) => void;
}

export const useSnowballStore = create<SnowballState>((set) => ({
    radius: 0.5,
    movementSpeed: 10,
    isAccelerating: false,
    isDecelerating: false,
    isColliding: false,
    currentVelocity: 0,
    setRadius: (radius) => set({ radius }),
    setPhysicsState: (isAccelerating, isDecelerating) => set({ isAccelerating, isDecelerating }),
    setMovementSpeed: (speed) => set({ movementSpeed: speed }),
    setIsColliding: (isColliding) => set({ isColliding }),
    setCurrentVelocity: (velocity) => set({ currentVelocity: velocity }),
}));
