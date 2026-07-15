import { create } from "zustand";
import type { AuthUser } from "@/features/accounts/auth/types";

interface AuthState {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setUser: (user: AuthUser | null) => void;
  clearUser: () => void;
  setLoading: (loading: boolean) => void;
}

// Global auth state store; starts in a loading state until the session check resolves.
export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isAuthenticated: false,
  isLoading: true,

  setUser: (user) =>
    set(() => ({
      user,
      isAuthenticated: user !== null,
      isLoading: false,
    })),

  clearUser: () =>
    set(() => ({
      user: null,
      isAuthenticated: false,
      isLoading: false,
    })),

  setLoading: (loading) => set(() => ({ isLoading: loading })),
}));
