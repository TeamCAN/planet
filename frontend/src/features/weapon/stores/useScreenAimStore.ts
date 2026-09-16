import { create } from "zustand";

// Publish only target changes; position sampling stays in the render loop.
export const useScreenAimStore = create<{ enemyId: string | null }>(() => ({ enemyId: null }));
export function publishScreenAim(enemyId: string | null) {
  if (useScreenAimStore.getState().enemyId !== enemyId) useScreenAimStore.setState({ enemyId });
}
