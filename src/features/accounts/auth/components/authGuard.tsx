import type { ReactNode } from "react";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";

interface AuthGuardProps {
  children: ReactNode;
  fallback: ReactNode;
}

export default function AuthGuard({ children, fallback }: AuthGuardProps) {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isLoading = useAuthStore((state) => state.isLoading);

  if (isLoading) {
    return (
      <div className="auth-guard__loading">
        <p>Loading...</p>
      </div>
    );
  }

  return <>{isAuthenticated ? children : fallback}</>;
}
