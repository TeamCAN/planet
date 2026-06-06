import { useState, useEffect } from "react";
import LoginForm from "@/features/accounts/auth/components/loginForm";
import SignUpForm from "@/features/accounts/auth/components/signUpForm";
import SocialLoginButtons from "@/features/accounts/auth/components/socialLoginButtons";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { useGamePhaseStore } from "@/scenes/stores/useGamePhaseStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import { useAuth } from "@/features/accounts/auth/hooks/useAuth";
import { supportedProviders } from "@/features/accounts/auth/constants";
import HtmlButton from "@/features/ui/components/HtmlButton";
import PlanetBackground from "@/scenes/PlanetBackground";
import "@/features/ui/styles/entry-screen.css";

type Tab = "login" | "signup";

/* ── 이미 로그인된 상태 ── */
function AlreadyLoggedInCard() {
  const user = useAuthStore((state) => state.user);
  const enterAsUser = useGamePhaseStore((state) => state.enterAsUser);
  const setCurrentScene = useSceneStore((state) => state.setCurrentScene);
  const lastGameScene = useSceneStore((state) => state.lastGameScene);
  const { logout } = useAuth();

  if (!user) return null;

  const handleEnter = () => {
    enterAsUser();
    setCurrentScene(lastGameScene);
  };

  return (
    <div className="es__already-logged">
      <div className="es__avatar-wrap">
        {user.photoURL ? (
          <img
            className="es__avatar"
            src={user.photoURL}
            alt="avatar"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="es__avatar-placeholder">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/>
            </svg>
          </div>
        )}
        <p className="es__user-name">{user.displayName ?? "플레이어"}</p>
        <p className="es__user-email">{user.email}</p>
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

/* ── 인증 폼 (탭) ── */
function AuthCard() {
  const [tab, setTab] = useState<Tab>("login");
  const isLoading = useAuthStore((state) => state.isLoading);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const enterAsUser = useGamePhaseStore((state) => state.enterAsUser);
  const setCurrentScene = useSceneStore((state) => state.setCurrentScene);
  const lastGameScene = useSceneStore((state) => state.lastGameScene);

  useEffect(() => {
    if (isAuthenticated) {
      enterAsUser();
      setCurrentScene(lastGameScene);
    }
  }, [isAuthenticated, enterAsUser, setCurrentScene, lastGameScene]);

  if (isLoading) {
    return <div className="es__loading">Loading</div>;
  }

  return (
    <>
      <div className="es__tabs">
        <button
          className={`es__tab${tab === "login" ? " es__tab--active" : ""}`}
          onClick={() => setTab("login")}
        >
          로그인
        </button>
        <button
          className={`es__tab${tab === "signup" ? " es__tab--active" : ""}`}
          onClick={() => setTab("signup")}
        >
          회원가입
        </button>
      </div>

      {tab === "login" ? <LoginForm hideSwitch /> : <SignUpForm hideSwitch />}

      {supportedProviders.length > 0 && (
        <>
          <div className="es__divider"><span>또는</span></div>
          <SocialLoginButtons />
        </>
      )}
    </>
  );
}

/* ── 메인 ── */
export default function EntryScreen() {
  const enterAsGuest = useGamePhaseStore((state) => state.enterAsGuest);
  const setCurrentScene = useSceneStore((state) => state.setCurrentScene);
  const lastGameScene = useSceneStore((state) => state.lastGameScene);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isLoading = useAuthStore((state) => state.isLoading);

  const handleEnterAsGuest = () => {
    enterAsGuest();
    setCurrentScene(lastGameScene);
  };
  
  return (
    <div className="es">
      {/* ── 3D 행성 배경 ── */}
      <PlanetBackground />

      {/* ── 그라디언트 보정 레이어 (가독성) ── */}
      <div className="es__vignette" />

      {/* ── UI 오버레이 ── */}
      <div className="es__overlay">
        {/* 로고 */}
        <div className="es__brand">
          <span className="es__brand-dot" />
          <h1 className="es__title">PLANET</h1>
          <span className="es__brand-dot" />
        </div>
        <p className="es__tagline">Explore the Universe</p>

        {/* 카드 */}
        <div className="es__card">
          {!isLoading && isAuthenticated ? (
            <AlreadyLoggedInCard />
          ) : (
            <AuthCard />
          )}
        </div>

        {/* 게스트 */}
        <div className="es__guest">
          <HtmlButton
            variant="ghost"
            size="md"
            fullWidth
            onClick={handleEnterAsGuest}
            style={{ marginTop: "10px" }}
          >
            게스트로 입장
          </HtmlButton>
        </div>
      </div>

      <span className="es__version">v0.1.0 alpha</span>
    </div>
  );
}
