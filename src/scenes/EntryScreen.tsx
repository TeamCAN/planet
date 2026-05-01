import { useState, useEffect } from "react";
import LoginForm from "@/features/accounts/auth/components/loginForm";
import SignUpForm from "@/features/accounts/auth/components/signUpForm";
import SocialLoginButtons from "@/features/accounts/auth/components/socialLoginButtons";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { useGamePhaseStore } from "@/scenes/stores/useGamePhaseStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import { useAuth } from "@/features/accounts/auth/hooks/useAuth";
import HtmlButton from "@/features/ui/components/HtmlButton";
import "@/features/ui/styles/entry-screen.css";

type Tab = "login" | "signup";

function AlreadyLoggedInCard() {
  const user = useAuthStore((state) => state.user);
  const enterAsUser = useGamePhaseStore((state) => state.enterAsUser);
  const setCurrentScene = useSceneStore((state) => state.setCurrentScene);
  const { logout } = useAuth();

  if (!user) return null;

  const handleEnter = () => {
    enterAsUser();
    setCurrentScene("GAME");
  };

  return (
    <div className="entry-screen__already-logged">
      <div className="entry-screen__avatar-wrap">
        {user.photoURL ? (
          <img
            className="entry-screen__avatar"
            src={user.photoURL}
            alt="avatar"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="entry-screen__avatar-placeholder">👤</div>
        )}
        <p className="entry-screen__user-name">{user.displayName ?? "플레이어"}</p>
        <p className="entry-screen__user-email">{user.email}</p>
      </div>

      <HtmlButton variant="primary" size="md" fullWidth onClick={handleEnter}>
        게임 입장
      </HtmlButton>

      <HtmlButton variant="text" size="sm" type="button" onClick={() => logout()}>
        다른 계정으로 로그인
      </HtmlButton>
    </div>
  );
}

function AuthCard() {
  const [tab, setTab] = useState<Tab>("login");
  const isLoading = useAuthStore((state) => state.isLoading);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const enterAsUser = useGamePhaseStore((state) => state.enterAsUser);
  const setCurrentScene = useSceneStore((state) => state.setCurrentScene);

  useEffect(() => {
    if (isAuthenticated) {
      enterAsUser();
      setCurrentScene("GAME");
    }
  }, [isAuthenticated, enterAsUser, setCurrentScene]);

  if (isLoading) {
    return (
      <div style={{ textAlign: "center", color: "rgba(148,163,184,0.6)", padding: "28px 0", fontSize: "0.85em", letterSpacing: "0.1em" }}>
        LOADING...
      </div>
    );
  }

  return (
    <>
      <div className="entry-screen__tabs">
        <button
          className={`entry-screen__tab${tab === "login" ? " entry-screen__tab--active" : ""}`}
          onClick={() => setTab("login")}
        >
          로그인
        </button>
        <button
          className={`entry-screen__tab${tab === "signup" ? " entry-screen__tab--active" : ""}`}
          onClick={() => setTab("signup")}
        >
          회원가입
        </button>
      </div>

      {tab === "login" ? <LoginForm hideSwitch /> : <SignUpForm hideSwitch />}

      <div className="entry-screen__divider">
        <span>또는</span>
      </div>

      <SocialLoginButtons />
    </>
  );
}

export default function EntryScreen() {
  const enterAsGuest = useGamePhaseStore((state) => state.enterAsGuest);
  const setCurrentScene = useSceneStore((state) => state.setCurrentScene);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isLoading = useAuthStore((state) => state.isLoading);

  const handleEnterAsGuest = () => {
    enterAsGuest();
    setCurrentScene("GAME");
  };
  return (
    <div className="entry-screen">
      <div className="entry-screen__nebula entry-screen__nebula--1" />
      <div className="entry-screen__nebula entry-screen__nebula--2" />
      <div className="entry-screen__nebula entry-screen__nebula--3" />
      <div className="entry-screen__stars" />

      <div className="entry-screen__planet-wrap">
        <div className="entry-screen__planet-ring" />
        <div className="entry-screen__planet" />
        <div className="entry-screen__planet-atmo" />
      </div>

      <div className="entry-screen__content">
        <div className="entry-screen__title">
          <p className="entry-screen__title-eyebrow">Welcome to</p>
          <h1 className="entry-screen__title-main">PLANET</h1>
          <p className="entry-screen__title-sub">Explore the Universe</p>
        </div>

        <div className="entry-screen__card">
          {!isLoading && isAuthenticated ? (
            <AlreadyLoggedInCard />
          ) : (
            <AuthCard />
          )}

          <HtmlButton
            variant="ghost"
            size="md"
            fullWidth
            onClick={handleEnterAsGuest}
            style={{ marginTop: "10px" }}
          >
            비회원으로 입장 (게스트)
          </HtmlButton>
        </div>
      </div>

      <span className="entry-screen__version">v0.1.0 alpha</span>
    </div>
  );
}
