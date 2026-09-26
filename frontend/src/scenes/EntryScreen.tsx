import { useEffect, useRef, useState } from "react";
import LoginForm from "@/features/accounts/auth/components/loginForm";
import SignUpForm from "@/features/accounts/auth/components/signUpForm";
import SocialLoginButtons from "@/features/accounts/auth/components/socialLoginButtons";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { getLastGuestNickname, useGamePhaseStore } from "@/scenes/stores/useGamePhaseStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import { useEntryUiStore } from "@/scenes/stores/useEntryUiStore";
import { useAuth } from "@/features/accounts/auth/hooks/useAuth";
import { supportedProviders } from "@/features/accounts/auth/constants";
import HtmlButton from "@/features/ui/components/HtmlButton";
import FormField from "@/global/components/formField";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";
import * as userService from "@/features/accounts/user/services/userService";
import { setEntryPlanetMotionTarget } from "@/scenes/entry/entryPlanetTransitionState";
import "@/features/ui/styles/entry-screen.css";
import { useTimeStore } from "@/features/time";

function EntryPlanetHero() {
  const heroRef = useRef<HTMLDivElement>(null);
  const [loadedPlanets, setLoadedPlanets] = useState(0);

  useEffect(() => {
    const hero = heroRef.current;
    if (!hero || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    let currentX = 0;
    let currentY = 0;
    let targetX = 0;
    let targetY = 0;

    const render = () => {
      currentX += (targetX - currentX) * 0.065;
      currentY += (targetY - currentY) * 0.065;
      hero.style.setProperty("--es-planet-x", `${currentX.toFixed(2)}px`);
      hero.style.setProperty("--es-planet-y", `${currentY.toFixed(2)}px`);
      hero.style.setProperty("--es-depth-x", `${(currentX * -0.32).toFixed(2)}px`);
      hero.style.setProperty("--es-depth-y", `${(currentY * -0.32).toFixed(2)}px`);
      frame = window.requestAnimationFrame(render);
    };

    const handlePointerMove = (event: PointerEvent) => {
      const x = event.clientX / window.innerWidth - 0.5;
      const y = event.clientY / window.innerHeight - 0.5;
      targetX = x * -14;
      targetY = y * -10;
    };

    const settle = () => {
      targetX = 0;
      targetY = 0;
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.documentElement.addEventListener("mouseleave", settle);
    frame = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", handlePointerMove);
      document.documentElement.removeEventListener("mouseleave", settle);
    };
  }, []);

  return (
    <div ref={heroRef} className="es__hero" aria-hidden="true">
      <div className={`es__planet-stage${loadedPlanets === 3 ? " es__planet-stage--cycling" : ""}`}>
        <span className="es__planet-glow" />
        <span className="es__planet-atmosphere" />
        <img
          className="es__planet-image es__planet-image--winter"
          src="/assets/entry/entry-planet-winter.png"
          alt=""
          decoding="async"
          draggable={false}
          onLoad={() => setLoadedPlanets((loaded) => loaded | 1)}
        />
        <img
          className="es__planet-image es__planet-image--autumn"
          src="/assets/entry/entry-planet-autumn.png"
          alt=""
          decoding="async"
          draggable={false}
          onLoad={() => setLoadedPlanets((loaded) => loaded | 2)}
        />
        <span className="es__planet-shade" />
        <span className="es__planet-sheen" />
      </div>
    </div>
  );
}

/**
 * Entry의 2D 아트에서 3D 선택 씬으로 즉시 전환한다. 선택 씬이 마운트되면
 * 자체 로더가 GPU 리소스 준비가 끝날 때까지 화면을 가린다.
 */
function useLaunchToPlanetSelect() {
  const setCurrentScene = useSceneStore((state) => state.setCurrentScene);

  return (enter: () => void) => {
    if (useEntryUiStore.getState().transition !== "idle") return;
    setEntryPlanetMotionTarget("select");
    useEntryUiStore.getState().resetTransition();
    setCurrentScene("PLANET_SELECT");

    const runSessionWork = () => enter();
    if ("requestIdleCallback" in window) {
      window.requestIdleCallback(runSessionWork, { timeout: 700 });
    } else {
      globalThis.setTimeout(runSessionWork, 0);
    }
  };
}

/* ── Already logged in ── */
function EntryNicknameForm({ defaultName = "", onEnter, busy = false, error = "" }: {
  defaultName?: string;
  onEnter: (name: string) => void;
  busy?: boolean;
  error?: string;
}) {
  const [nickname, setNickname] = useState(defaultName);
  const name = nickname.trim();

  return (
    <form className="es__nickname-form" onSubmit={(event) => { event.preventDefault(); if (name) onEnter(name); }}>
      <FormField
        id="entry-nickname"
        label="이번 입장에 사용할 닉네임"
        type="text"
        value={nickname}
        onChange={(event) => setNickname(event.target.value)}
        placeholder="닉네임을 입력하세요"
        maxLength={40}
        autoComplete="off"
        autoFocus
      />
      {error && <p className="auth-form__error">{error}</p>}
      <HtmlButton variant="primary" size="md" fullWidth type="submit" disabled={!name || busy}>
        닉네임 설정
      </HtmlButton>
    </form>
  );
}

function AlreadyLoggedInCard() {
  const user = useAuthStore((state) => state.user);
  const enterAsUser = useGamePhaseStore((state) => state.enterAsUser);
  const launch = useLaunchToPlanetSelect();
  const { logout } = useAuth();
  const [lastNickname, setLastNickname] = useState("");
  const [profileLoading, setProfileLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const uid = user?.uid;

  useEffect(() => {
    if (!uid) return;
    let active = true;
    userService.getProfile(uid)
      .then((profile) => {
        if (active) setLastNickname(
          profile?.lastEntryNickname?.trim()
          || localStorage.getItem(`planet.last-entry-nickname.${uid}`)?.trim()
          || "",
        );
      })
      .catch(() => { if (active) setError("마지막 닉네임을 불러오지 못했습니다."); })
      .finally(() => { if (active) setProfileLoading(false); });
    return () => { active = false; };
  }, [uid]);

  if (!user) return null;

  // Trigger the enter-to-select transition for an already authenticated user.
  const handleEnter = (name: string) => {
    if (saving) return;
    setSaving(true);
    setError("");
    userService.updateProfile(user.uid, { lastEntryNickname: name })
      .then(() => {
        useNameTagStore.getState().setLocalName(name);
        launch(enterAsUser);
      })
      .catch(() => setError("닉네임을 저장하지 못했습니다. 다시 시도해 주세요."))
      .finally(() => setSaving(false));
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

      {profileLoading ? <div className="es__loading">Loading</div> :
        <EntryNicknameForm defaultName={lastNickname} onEnter={handleEnter} busy={saving} error={error} />}

      <HtmlButton variant="text" size="sm" type="button" onClick={() => logout()}>
        Sign in with another account
      </HtmlButton>
    </div>
  );
}

function GuestLoggedInCard() {
  const guestName = useGamePhaseStore((state) => state.guestInfo?.guestName);
  const enterAsGuest = useGamePhaseStore((state) => state.enterAsGuest);
  const leaveGuest = useGamePhaseStore((state) => state.leaveGuest);
  const launch = useLaunchToPlanetSelect();

  return (
    <div className="es__already-logged">
      <div className="es__avatar-wrap">
        <div className="es__avatar-placeholder">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3.6 8 7"/>
          </svg>
        </div>
        <p className="es__user-name">Guest</p>
      </div>

      <EntryNicknameForm defaultName={guestName || getLastGuestNickname()} onEnter={(name) => launch(() => enterAsGuest(name))} />
      <HtmlButton variant="text" size="sm" type="button" onClick={() => void leaveGuest().catch(console.error)}>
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
  const [guestNicknameOpen, setGuestNicknameOpen] = useState(false);
  const isGuest = useGamePhaseStore((state) => state.isGuest);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isLoading = useAuthStore((state) => state.isLoading);
  const launch = useLaunchToPlanetSelect();
  const timePhase = useTimeStore((state) => state.phase);

  // Trigger the enter-to-select transition for a guest (no auth) session.
  const handleEnterAsGuest = () => {
    setGuestNicknameOpen(true);
  };

  return (
    <div className={`es es--time-${timePhase}`}>
        <EntryPlanetHero />
        {/* ── Gradient overlay (readability) ── */}
        <div className="es__vignette" />

        {/* ── UI overlay ── */}
        <div className="es__overlay">
          {/* Logo */}
          <div className="es__brand">
            <img className="es__logo-img" src="/assets/brand/planet-logo.svg" alt="" aria-hidden="true" />
            <h1 className="es__title">PLANET</h1>
          </div>

          {/* Card */}
          <div className="es__card">
            {!isLoading && isGuest ? (
              <GuestLoggedInCard />
            ) : !isLoading && isAuthenticated ? (
              <AlreadyLoggedInCard />
            ) : guestNicknameOpen ? (
              <div className="es__already-logged">
                <EntryNicknameForm defaultName={getLastGuestNickname()} onEnter={(name) => launch(() => enterAsGuest(name))} />
                <HtmlButton variant="text" size="sm" type="button" onClick={() => setGuestNicknameOpen(false)}>뒤로</HtmlButton>
              </div>
            ) : (
              <AuthCard />
            )}
          </div>

          {/* Guest */}
          {!isGuest && !isAuthenticated && !guestNicknameOpen && <div className="es__guest">
            <HtmlButton
              variant="ghost"
              size="md"
              fullWidth
              onClick={handleEnterAsGuest}
              disabled={isLoading}
              style={{ marginTop: "10px" }}
            >
              Enter as Guest
            </HtmlButton>
          </div>}
        </div>

        <span className="es__version">v0.1.0 alpha</span>
    </div>
  );
}
