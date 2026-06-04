import { useEffect } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/db/firebase/config";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { useGamePhaseStore } from "@/scenes/stores/useGamePhaseStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import type { AuthUser } from "@/features/accounts/auth/types";

export const useAuthStateListener = () => {
  const setUser = useAuthStore((state) => state.setUser);
  const clearUser = useAuthStore((state) => state.clearUser);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) {
        const user: AuthUser = {
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: firebaseUser.displayName,
          photoURL: firebaseUser.photoURL,
        };
        setUser(user);
      } else {
        clearUser();
        useGamePhaseStore.getState().backToEntry();
        useSceneStore.getState().setCurrentScene("ENTRY");
      }
    });

    return unsubscribe;
  }, [setUser, clearUser]);
};
