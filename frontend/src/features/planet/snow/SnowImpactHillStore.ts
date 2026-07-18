import * as THREE from 'three';
import { create } from 'zustand';

export interface SnowImpactHill { id: string; position: THREE.Vector3; radius: number; color: string; }
interface State {
  hills: SnowImpactHill[];
  height: number;
  addHill: (position: THREE.Vector3, radius: number, id?: string) => string;
  setHeight: (height: number) => void;
  clear: () => void;
}
let nextId = 1;
export const useSnowImpactHillStore = create<State>((set) => ({
  hills: [],
  height: 15.75,
  addHill: (position, radius, id) => {
    const hillId = id ?? `local:${nextId++}`;
    set((state) => {
      if (state.hills.some((hill) => hill.id === hillId)) return state;
      return { hills: [...state.hills, { id: hillId, position: position.clone(), radius, color: new THREE.Color('#d9e7f2').lerp(new THREE.Color('#6f8fa8'), THREE.MathUtils.clamp((radius - 0.5) / 2.5, 0, 1)).getStyle() }] };
    });
    return hillId;
  },
  setHeight: (height) => set({ height }),
  clear: () => set({ hills: [] }),
}));
