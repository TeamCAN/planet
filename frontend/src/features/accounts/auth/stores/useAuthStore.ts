import { create } from "zustand";
import type { AuthSession, AuthUser } from "@/features/accounts/auth/types";

interface AuthState {
  user: AuthUser | null;
  isGuest: boolean;
  useAdmin: boolean;
  isBackendUnreachable: boolean;
  isAuthenticated: boolean;
  isLoading: boolean;
  setSession: (session: AuthSession) => void;
  setGuest: (isGuest: boolean) => void;
  setAdminPolicy: (useAdmin: boolean) => void;
  setBackendUnreachable: (isBackendUnreachable: boolean) => void;
  clearUser: () => void;
  setLoading: (loading: boolean) => void;
}

// Global auth state store; starts in a loading state until the session check resolves.
export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isGuest: false,
  useAdmin: true,
  isBackendUnreachable: false,
  isAuthenticated: false,
  isLoading: true,

  setSession: (session) =>
    set(() => ({
      user: session.user,
      isGuest: false,
      useAdmin: session.useAdmin !== false,
      isAuthenticated: true,
      isLoading: false,
    })),

  setGuest: (isGuest) => set({ isGuest }),

  setAdminPolicy: (useAdmin) => set({ useAdmin: useAdmin !== false }),

  // Kept apart from clearUser, which also runs when the session check fails.
  setBackendUnreachable: (isBackendUnreachable) => set({ isBackendUnreachable }),

  clearUser: () =>
    set(() => ({
      user: null,
      isGuest: false,
      useAdmin: true,
      isAuthenticated: false,
      isLoading: false,
    })),

  setLoading: (loading) => set(() => ({ isLoading: loading })),
}));
