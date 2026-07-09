import { useEffect } from "react";
import LoginForm from "@/features/accounts/auth/components/loginForm";
import SignUpForm from "@/features/accounts/auth/components/signUpForm";
import SocialLoginButtons from "@/features/accounts/auth/components/socialLoginButtons";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { useGamePhaseStore } from "@/scenes/stores/useGamePhaseStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import { useEntryUiStore, TRANSITION_MS } from "@/scenes/stores/useEntryUiStore";
import { useAuth } from "@/features/accounts/auth/hooks/useAuth";
import { supportedProviders } from "@/features/accounts/auth/constants";
import HtmlButton from "@/features/ui/components/HtmlButton";
import "@/features/ui/styles/entry-screen.css";

/**
 * 게임 입장 시: 게임 단계를 갱신하고, 메인 행성 확대 연출을 켠 뒤
 * 잠시 후 행성 선택 씬으로 전환한다.
 */
function useLaunchToPlanetSelect() {
  const setCurrentScene = useSceneStore((state) => state.setCurrentScene);
  const beginTransition = useEntryUiStore((state) => state.beginTransition);

  return (enter: () => void) => {
    if (useEntryUiStore.getState().transition !== "idle") return;
    enter();
    beginTransition("enterToSelect");
    window.setTimeout(() => {
      setCurrentScene("PLANET_SELECT");
    }, TRANSITION_MS.enterToSelect);
  };
}

/* ── Already logged in ── */
function AlreadyLoggedInCard() {
  const user = useAuthStore((state) => state.user);
  const enterAsUser = useGamePhaseStore((state) => state.enterAsUser);
  const launch = useLaunchToPlanetSelect();
  const { logout } = useAuth();

  if (!user) return null;

  // Trigger the enter-to-select transition for an already authenticated user.
  const handleEnter = () => {
    launch(enterAsUser);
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
        <p className="es__user-name">{user.displayName ?? "Player"}</p>
        <p className="es__user-email">{user.email}</p>
      </div>

      <HtmlButton variant="primary" size="md" fullWidth onClick={handleEnter}>
        Enter Game
      </HtmlButton>

      <HtmlButton variant="text" size="sm" type="button" onClick={() => logout()}>
        Sign in with another account
      </HtmlButton>
    </div>
  );
}

/* ── Auth form (tabs) ── */
function AuthCard() {
  const tab = useEntryUiStore((state) => state.authTab);
  const setTab = useEntryUiStore((state) => state.setAuthTab);
  const isLoading = useAuthStore((state) => state.isLoading);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const enterAsUser = useGamePhaseStore((state) => state.enterAsUser);
  const launch = useLaunchToPlanetSelect();

  // Automatically proceed to the planet select screen once auth completes (e.g. social login redirect).
  useEffect(() => {
    if (isAuthenticated) {
      launch(enterAsUser);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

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
          Login
        </button>
        <button
          className={`es__tab${tab === "signup" ? " es__tab--active" : ""}`}
          onClick={() => setTab("signup")}
        >
          Sign Up
        </button>
      </div>

      {tab === "login" ? <LoginForm hideSwitch /> : <SignUpForm hideSwitch />}

      {supportedProviders.length > 0 && (
        <>
          <div className="es__divider"><span>OR</span></div>
          <SocialLoginButtons />
        </>
      )}
    </>
  );
}

/* ── Main ── */
export default function EntryScreen() {
  const enterAsGuest = useGamePhaseStore((state) => state.enterAsGuest);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isLoading = useAuthStore((state) => state.isLoading);
  const transition = useEntryUiStore((state) => state.transition);
  const resetTransition = useEntryUiStore((state) => state.resetTransition);
  const launch = useLaunchToPlanetSelect();

  const leaving = transition === "enterToSelect";
  const arriving = transition === "selectToEnter";

  // 도착(Back) 시 행성이 배경으로 안착하면 idle로 복귀. (UI 진입 연출은 CSS es-rise가 담당)
  useEffect(() => {
    if (arriving) {
      const timer = window.setTimeout(() => resetTransition(), TRANSITION_MS.entryArrive);
      return () => window.clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Trigger the enter-to-select transition for a guest (no auth) session.
  const handleEnterAsGuest = () => {
    launch(enterAsGuest);
  };

  return (
    <div className="es">
      {/* ── 3D planet background는 App에 상주(App.tsx)하므로 여기서 렌더하지 않는다 ── */}

      {/* ── Gradient overlay (readability) ── */}
      <div className="es__vignette" />

      {/* ── UI overlay ── */}
      <div className={`es__overlay${leaving ? " es__overlay--leaving" : ""}`}>
        {/* Logo */}
        <div className="es__brand">
          <img className="es__logo-img" src="/assets/brand/planet-logo.svg" alt="" aria-hidden="true" />
          <h1 className="es__title">PLANET</h1>
        </div>

        {/* Card */}
        <div className="es__card">
          {!isLoading && isAuthenticated ? (
            <AlreadyLoggedInCard />
          ) : (
            <AuthCard />
          )}
        </div>

        {/* Guest */}
        <div className="es__guest">
          <HtmlButton
            variant="ghost"
            size="md"
            fullWidth
            onClick={handleEnterAsGuest}
            style={{ marginTop: "10px" }}
          >
            Enter as Guest
          </HtmlButton>
        </div>
      </div>

      <span className="es__version">v0.1.0 alpha</span>
    </div>
  );
}
