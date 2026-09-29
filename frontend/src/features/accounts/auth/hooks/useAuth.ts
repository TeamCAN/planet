import { useCallback } from "react";
import { useAsyncAction } from "@/global/hooks/useAsyncAction";
import * as authService from "@/features/accounts/auth/services/authService";
import type { AuthUser, AuthProviderType } from "@/features/accounts/auth/types";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { useGamePhaseStore } from "@/scenes/stores/useGamePhaseStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";

// Exposes email/password and social auth actions, wiring results into the auth store and app scene state.
export const useAuth = () => {
  const { loading, error, execute, reset } = useAsyncAction<AuthUser | void>();
  const setSession = useAuthStore((state) => state.setSession);
  const clearUser = useAuthStore((state) => state.clearUser);

  const login = useCallback(
    (email: string, password: string) =>
      execute(async () => {
        const session = await authService.signIn(email, password);
        setSession(session);
        return session.user;
      }),
    [execute, setSession],
  );

  const signUp = useCallback(
    (email: string, password: string) =>
      execute(async () => {
        const session = await authService.signUp(email, password);
        setSession(session);
        return session.user;
      }),
    [execute, setSession],
  );

  // Clears local auth/game state immediately, then tells the server to end the session.
  const logout = useCallback(
    () =>
      execute(async () => {
        clearUser();
        useGamePhaseStore.getState().backToEntry();
        useSceneStore.getState().setCurrentScene("ENTRY");
        await authService.signOut();
      }),
    [clearUser, execute],
  );

  const loginWithProvider = useCallback(
    (providerType: AuthProviderType) =>
      execute(() => authService.signInWithProvider(providerType)),
    [execute],
  );

  const sendResetPassword = useCallback(
    (email: string) => execute(() => authService.resetPassword(email)),
    [execute],
  );

  return { login, signUp, logout, loginWithProvider, sendResetPassword, loading, error, reset };
};
