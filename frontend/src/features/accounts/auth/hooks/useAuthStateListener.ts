import { useEffect } from "react";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { useGamePhaseStore } from "@/scenes/stores/useGamePhaseStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import { getSession } from "@/features/accounts/auth/services/authService";

// Skip forcing the entry scene in dev builds so hot-reload doesn't kick devs back to the entry flow.
const shouldUseEntryFlow = !import.meta.env.DEV;

// On mount, restores an existing session (if any) into the auth store, or resets to the entry flow if none exists.
export const useAuthStateListener = () => {
  const setUser = useAuthStore((state) => state.setUser);
  const clearUser = useAuthStore((state) => state.clearUser);

  useEffect(() => {
    let active = true;

    getSession()
      .then((user) => {
        if (!active) return;
        if (user) {
          setUser(user);
          return;
        }
        clearUser();
        useGamePhaseStore.getState().backToEntry();
        if (shouldUseEntryFlow) {
          useSceneStore.getState().setCurrentScene("ENTRY");
        }
      })
      .catch(() => {
        if (!active) return;
        clearUser();
        useGamePhaseStore.getState().backToEntry();
        if (shouldUseEntryFlow) {
          useSceneStore.getState().setCurrentScene("ENTRY");
        }
      });

    return () => {
      active = false;
    };
  }, [setUser, clearUser]);
};
