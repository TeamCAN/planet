import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import UserProfile from "@/features/accounts/user/components/userProfile";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { useGamePhaseStore } from "@/scenes/stores/useGamePhaseStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import * as userService from "@/features/accounts/user/services/userService";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";
import HtmlButton from "@/features/ui/components/HtmlButton";
import "@/features/ui/styles/entry-screen.css";


function GameAuthOverlay() {
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const backToEntry = useGamePhaseStore((state) => state.backToEntry);
  const enterAsUser = useGamePhaseStore((state) => state.enterAsUser);
  const setCurrentScene = useSceneStore((state) => state.setCurrentScene);

  const handleGoToEntry = () => {
    backToEntry();
    setCurrentScene("ENTRY");
  };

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
      const savedName = profile?.displayName?.trim()
        || user.displayName?.trim()
        || user.email?.split("@")[0]
        || "Player";
      useNameTagStore.getState().setLocalName(savedName);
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

  // 게스트 모드: 좌상단에 게스트 ID + 로그인 버튼
  const guestInfo = useGamePhaseStore.getState().guestInfo;

  return (
    <div style={{ position: "fixed", top: 20, left: 20, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "6px" }}>
      {guestInfo && (
        <div style={{ padding: "4px 10px", background: "rgba(0,0,0,0.45)", borderRadius: "6px", border: "1px solid rgba(148,163,184,0.2)" }}>
          <p style={{ margin: 0, fontSize: "0.65em", color: "rgba(148,163,184,0.5)", letterSpacing: "0.08em" }}>게스트 ID</p>
          <p style={{ margin: 0, fontSize: "0.8em", color: "rgba(148,163,184,0.9)", fontFamily: "monospace" }}>{guestInfo.guestId}</p>
        </div>
      )}
      <HtmlButton variant="overlay" size="sm" onClick={handleGoToEntry}>
        로그인 / 회원가입
      </HtmlButton>
    </div>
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
