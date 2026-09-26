import { useEffect } from "react";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { useGamePhaseStore } from "@/scenes/stores/useGamePhaseStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import { getSession } from "@/features/accounts/auth/services/authService";
import { auth } from "@/db/firebase/config";
import { onAuthStateChanged } from "firebase/auth";

// Skip forcing the entry scene in dev builds so hot-reload doesn't kick devs back to the entry flow.
const shouldUseEntryFlow = !import.meta.env.DEV;

// Restored accounts must pass through Entry to choose a session nickname.
export const useAuthStateListener = () => {
  const setUser = useAuthStore((state) => state.setUser);
  const clearUser = useAuthStore((state) => state.clearUser);

  useEffect(() => {
    let active = true;
    let isInitialAuthCheck = true;

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      const shouldResetScene = shouldUseEntryFlow && !isInitialAuthCheck;
      isInitialAuthCheck = false;
      if (firebaseUser?.isAnonymous) {
        const phase = useSceneStore.getState().currentScene === "ENTRY" ? "entry" : "playing";
        useGamePhaseStore.getState().restoreGuest(firebaseUser.uid, phase);
        clearUser();
        return;
      }
      return getSession()
      .then((user) => {
        if (!active || auth.currentUser?.uid !== firebaseUser?.uid) return;
        if (user) {
          setUser(user);
          if (useSceneStore.getState().currentScene !== "ENTRY") {
            useGamePhaseStore.getState().backToEntry();
            useSceneStore.getState().setCurrentScene("ENTRY");
          }
          return;
        }
        clearUser();
        useGamePhaseStore.getState().backToEntry();
        if (shouldResetScene) {
          useSceneStore.getState().setCurrentScene("ENTRY");
        }
      })
      .catch(() => {
        if (!active || auth.currentUser?.uid !== firebaseUser?.uid) return;
        clearUser();
        useGamePhaseStore.getState().backToEntry();
        if (shouldResetScene) {
          useSceneStore.getState().setCurrentScene("ENTRY");
        }
      });
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [setUser, clearUser]);
};
