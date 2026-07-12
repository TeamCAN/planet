import { GoogleAuthProvider, GithubAuthProvider, type AuthProvider } from "firebase/auth";
import type { AuthProviderType } from "@/features/accounts/auth/types";

const providerMap: Record<AuthProviderType, () => AuthProvider> = {
  google: () => new GoogleAuthProvider(),
  github: () => new GithubAuthProvider(),
};

// Builds a Firebase AuthProvider instance for the given social provider type.
export const createAuthProvider = (type: AuthProviderType): AuthProvider => {
  const factory = providerMap[type];
  return factory();
};
