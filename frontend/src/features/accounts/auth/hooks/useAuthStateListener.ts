import { useEffect } from "react";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { useGamePhaseStore } from "@/scenes/stores/useGamePhaseStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import { BackendUnreachableError, getSession } from "@/features/accounts/auth/services/authService";
import { auth } from "@/db/firebase/config";
import { onAuthStateChanged } from "firebase/auth";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";
import { getProfile } from "@/features/accounts/user/services/userService";

// Skip forcing the entry scene in dev builds so hot-reload doesn't kick devs back to the entry flow.
const shouldUseEntryFlow = !import.meta.env.DEV;

// Local dev only for now: with the backend down, nobody can be granted the admin role.
const treatsUnreachableBackendAsAdmin = import.meta.env.DEV;

// Route the first auth result independently of the persisted scene.
export const useAuthStateListener = () => {
  const setSession = useAuthStore((state) => state.setSession);
  const clearUser = useAuthStore((state) => state.clearUser);
  const setAdminPolicy = useAuthStore((state) => state.setAdminPolicy);
  const setBackendUnreachable = useAuthStore((state) => state.setBackendUnreachable);

  useEffect(() => {
    let active = true;
    let isInitialAuthCheck = true;

    const markUnreachableBackend = (error: unknown) => {
      if (treatsUnreachableBackendAsAdmin && error instanceof BackendUnreachableError) {
        setBackendUnreachable(true);
      }
    };

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      const isInitial = isInitialAuthCheck;
      const shouldResetScene = isInitial || shouldUseEntryFlow;
      isInitialAuthCheck = false;
      if (firebaseUser?.isAnonymous) {
        clearUser();
        if (isInitial) {
          useGamePhaseStore.getState().backToEntry();
          useSceneStore.getState().setCurrentScene("ENTRY");
        } else {
          const phase = useSceneStore.getState().currentScene === "ENTRY" ? "entry" : "playing";
          useGamePhaseStore.getState().restoreGuest(firebaseUser.uid, phase);
        }
        return getSession().then((session) => {
          if (!active || auth.currentUser?.uid !== firebaseUser.uid) return;
          setBackendUnreachable(false);
          setAdminPolicy(session?.useAdmin !== false);
        }).catch((error) => {
          if (!active || auth.currentUser?.uid !== firebaseUser.uid) return;
          markUnreachableBackend(error);
        });
      }
      return getSession()
      .then(async (session) => {
        if (!active || auth.currentUser?.uid !== firebaseUser?.uid) return;
        // Signed out, getSession resolves without asking the backend.
        if (firebaseUser) setBackendUnreachable(false);
        if (session) {
          if (isInitial) {
            let nickname = session.user.displayName?.trim() || session.user.email?.split("@")[0] || "Player";
            try {
              const profile = await getProfile(session.user.uid);
              nickname = profile?.lastEntryNickname?.trim() || profile?.displayName?.trim() || nickname;
            } catch {
              // A profile request failure must not discard a valid login session.
            }
            if (!active || auth.currentUser?.uid !== firebaseUser?.uid) return;
            useNameTagStore.getState().setLocalName(nickname);
            useGamePhaseStore.getState().enterAsUser();
            useSceneStore.getState().setCurrentScene("PLANET_SELECT");
            setSession(session);
            return;
          }
          setSession(session);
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
      .catch((error) => {
        if (!active || auth.currentUser?.uid !== firebaseUser?.uid) return;
        clearUser();
        markUnreachableBackend(error);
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
  }, [setSession, clearUser, setAdminPolicy, setBackendUnreachable]);
};
