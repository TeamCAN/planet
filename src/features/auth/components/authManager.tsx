import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import AuthGuard from "@/features/auth/components/authGuard";
import LoginForm from "@/features/auth/components/loginForm";
import SignUpForm from "@/features/auth/components/signUpForm";
import SocialLoginButtons from "@/features/auth/components/socialLoginButtons";
import UserProfile from "@/features/user/components/userProfile";
import { useAuthStore } from "@/features/auth/stores/useAuthStore";
import * as userService from "@/features/user/services/userService";

function AuthPage() {
  const [mode, setMode] = useState<"login" | "signup">("login");

  return (
    <div className="auth-page">
      <div className="auth-page__card">
        {mode === "login" ? (
          <LoginForm onSwitchToSignUp={() => setMode("signup")} />
        ) : (
          <SignUpForm onSwitchToLogin={() => setMode("login")} />
        )}
        <div className="auth-page__divider">
          <span>OR</span>
        </div>
        <SocialLoginButtons />
      </div>
    </div>
  );
}

function AuthOverlay() {
  const user = useAuthStore((state) => state.user);

  useEffect(() => {
    if (user) {
      userService.createProfile(
        user.uid,
        user.email ?? "",
        user.displayName ?? "",
        user.photoURL ?? "",
      );
    }
  }, [user]);

  return (
    <AuthGuard fallback={<AuthPage />}>
      <div className="auth-overlay">
        <UserProfile />
      </div>
    </AuthGuard>
  );
}

export default function AuthManager() {
  const [container, setContainer] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const uiContainer = document.createElement("div");
    uiContainer.id = "auth-ui-container";
    document.body.appendChild(uiContainer);
    setContainer(uiContainer);

    return () => {
      document.body.removeChild(uiContainer);
    };
  }, []);

  return container ? createPortal(<AuthOverlay />, container) : null;
}
