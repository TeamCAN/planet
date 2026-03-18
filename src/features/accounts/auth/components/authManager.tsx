import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import UserProfile from "@/features/accounts/user/components/userProfile";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { useGamePhaseStore } from "@/features/ui/stores/useGamePhaseStore";
import * as userService from "@/features/accounts/user/services/userService";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";
import "@/features/ui/styles/entry-screen.css";

function GameAuthOverlay() {
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const backToEntry = useGamePhaseStore((state) => state.backToEntry);
  const enterAsUser = useGamePhaseStore((state) => state.enterAsUser);

  useEffect(() => {
    if (!user) return;

    const initProfile = async () => {
      await userService.createProfile(
        user.uid,
        user.email ?? "",
        user.displayName ?? "",
        user.photoURL ?? "",
      );

      const profile = await userService.getProfile(user.uid);
      const savedName = profile?.displayName?.trim();
      if (savedName) {
        useNameTagStore.getState().setLocalName(savedName);
      }
    };

    initProfile().catch(console.error);
    // 게스트 상태에서 로그인 성공 시 자동으로 user 상태 전환
    enterAsUser();
  }, [user, enterAsUser]);

  if (isAuthenticated) {
    return (
      <div className="auth-overlay">
        <UserProfile />
      </div>
    );
  }

  // 게스트 모드: 우상단에 작은 로그인 버튼
  return (
    <button className="game-login-btn" onClick={backToEntry}>
      로그인 / 회원가입
    </button>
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

  return container ? createPortal(<GameAuthOverlay />, container) : null;
}
