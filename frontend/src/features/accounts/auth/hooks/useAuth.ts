import { useCallback } from "react";
import { useAsyncAction } from "@/global/hooks/useAsyncAction";
import * as authService from "@/features/accounts/auth/services/authService";
import type { AuthUser, AuthProviderType } from "@/features/accounts/auth/types";

export const useAuth = () => {
  const { loading, error, execute, reset } = useAsyncAction<AuthUser | void>();

  const login = useCallback(
    (email: string, password: string) => execute(() => authService.signIn(email, password)),
    [execute],
  );

  const signUp = useCallback(
    (email: string, password: string) => execute(() => authService.signUp(email, password)),
    [execute],
  );

  const logout = useCallback(
    () => execute(() => authService.signOut()),
    [execute],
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
