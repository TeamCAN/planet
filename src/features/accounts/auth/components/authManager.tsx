import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import AuthGuard from "@/features/accounts/auth/components/authGuard";
import LoginForm from "@/features/accounts/auth/components/loginForm";
import SignUpForm from "@/features/accounts/auth/components/signUpForm";
import SocialLoginButtons from "@/features/accounts/auth/components/socialLoginButtons";
import UserProfile from "@/features/accounts/user/components/userProfile";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import * as userService from "@/features/accounts/user/services/userService";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";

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
    if (!user) return;

    const initProfile = async () => {
      // 프로필 생성(첫 가입 시에만 실제 write)
      await userService.createProfile(
        user.uid,
        user.email ?? "",
        user.displayName ?? "",
        user.photoURL ?? "",
      );

      // Firebase에 저장된 displayName을 localName으로 복원
      const profile = await userService.getProfile(user.uid);
      const savedName = profile?.displayName?.trim();
      if (savedName) {
        useNameTagStore.getState().setLocalName(savedName);
      }
    };

    initProfile().catch(console.error);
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
