import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { requestCameraPointerLock } from '@/features/camera/requestCameraPointerLock';
import ScreenSettingsPanel from '@/features/ui/components/ScreenSettingsPanel';
import AudioSettingsPanel from '@/features/ui/components/AudioSettingsPanel';
import ControlsSettingsPanel from '@/features/ui/components/ControlsSettingsPanel';
import LoadingScreen from '@/features/ui/components/LoadingScreen';
import { useAuth } from '@/features/accounts/auth/hooks/useAuth';
import { useAuthStore } from '@/features/accounts/auth/stores/useAuthStore';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { useGamePhaseStore } from '@/scenes/stores/useGamePhaseStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { progressionBlocksInput } from '@/features/progression/progressionInput';
import { useProgressionStore } from '@/features/progression/useProgressionStore';
import '@/features/ui/styles/escape-menu.css';
import { usePlayerDeathStore } from '@/features/player/death';
import { useEntryUiStore } from '@/scenes/stores/useEntryUiStore';
import { PLAYER_CONTROL_BINDINGS } from '@/global/constants';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';
import { createEscapeMenuInput } from '@/features/ui/escapeMenuInput';
import { getActiveCameraCanvas } from '@/features/camera/activeCameraCanvas';
import { useCameraUiStore } from '@/features/camera/cameraPointerLockPolicy';
import { activateModalFocus } from '@/features/ui/modalFocus';

const HIDDEN_SCENES = new Set(['ENTRY', 'PLANET_SELECT', 'SESSION_SELECT']);

export default function EscapeMenu() {
  const progressionOpen = useProgressionStore(state => state.open);
  const currentScene = useSceneStore((state) => state.currentScene);
  const isTransitionComplete = useLoadingStore((state) => state.isTransitionComplete);
  const playerSpawnStatus = useLoadingStore((state) => state.playerSpawnStatus);
  const [openedScene, setOpenedScene] = useState<string | null>(null);
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const { logout } = useAuth();
  const [tab, setTab] = useState<'general' | 'graphics' | 'audio' | 'controls' | 'user'>('general');
  const [entryTransition, setEntryTransition] = useState<'login' | 'logout' | null>(null);
  const [resumePrompt, setResumePrompt] = useState(false);
  const [resumeError, setResumeError] = useState('');
  const [resumePending, setResumePending] = useState(false);
  const resumeRequestRef = useRef(0);
  const resumePendingRef = useRef(false);
  const entryTransitionRef = useRef(false);
  const menuInputRef = useRef<ReturnType<typeof createEscapeMenuInput> | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const isDead = usePlayerDeathStore((state) => state.status === 'dead');
  const hidden = isDead || playerSpawnStatus === 'resolving' || playerSpawnStatus === 'failed' || HIDDEN_SCENES.has(currentScene) || !isTransitionComplete;
  const open = openedScene === currentScene;
  const focusMode = hidden || progressionOpen || entryTransition ? null : open ? 'menu' : resumePrompt ? 'resume' : null;

  useLayoutEffect(() => {
    if (!focusMode || !dialogRef.current) return;
    return activateModalFocus(dialogRef.current, {
      restoreFocus: () => {
        const loading = useLoadingStore.getState();
        if (usePlayerDeathStore.getState().status !== 'alive' || !loading.isTransitionComplete
          || ['resolving', 'failed'].includes(loading.playerSpawnStatus) || entryTransitionRef.current
          || progressionBlocksInput() || useSceneStore.getState().currentScene !== currentScene) return null;
        return getActiveCameraCanvas();
      },
    });
  }, [focusMode, currentScene]);

  useLayoutEffect(() => {
    useCameraUiStore.setState({ menuOpen: open || resumePrompt, transitioning: entryTransition !== null });
  }, [open, resumePrompt, entryTransition]);
  useEffect(() => () => {
    useCameraUiStore.setState({ menuOpen: false, transitioning: false });
  }, []);

  const resume = async () => {
    if (resumePendingRef.current || hidden || progressionBlocksInput() || entryTransitionRef.current) return;
    if (isMobileBrowser()) {
      setOpenedScene(null);
      setResumePrompt(false);
      return;
    }
    const canvas = getActiveCameraCanvas();
    if (!canvas) {
      setResumeError('게임 화면이 준비되지 않았습니다. 잠시 후 다시 눌러 주세요.');
      return;
    }
    const request = ++resumeRequestRef.current;
    resumePendingRef.current = true;
    setResumePending(true);
    setResumeError('');
    const result = await requestCameraPointerLock(canvas, 'resume');
    if (request !== resumeRequestRef.current) return;
    resumePendingRef.current = false;
    setResumePending(false);
    if (result === 'locked' && getActiveCameraCanvas() === canvas) {
      setOpenedScene(null);
      setResumePrompt(false);
    } else {
      setResumeError('마우스를 잠그지 못했습니다. 게임으로 돌아가기를 다시 눌러 주세요.');
    }
  };

  const handleEscape = useEffectEvent(() => {
    if (open) void resume();
    else {
      setResumeError('');
      setOpenedScene(useSceneStore.getState().currentScene);
    }
  });

  const handleRespawn = () => {
    if (!window.confirm('현재 위치에서 벗어나 리스폰 화면으로 이동할까요?')) return;
    setOpenedScene(null);
    usePlayerDeathStore.getState().triggerDeath('environment');
  };

  const moveToEntry = async (mode: 'login' | 'logout') => {
    if (entryTransition) return;
    setOpenedScene(null);
    setEntryTransition(mode);
    entryTransitionRef.current = true;
    useCameraUiStore.setState({ transitioning: true });
    menuInputRef.current?.invalidateLockSession();
    if (document.pointerLockElement) document.exitPointerLock();

    // 전환 오버레이가 그려진 뒤 인증·씬 상태 정리
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    // 기존 준비 이력은 유지하고 다음 착륙은 다시 준비
    useEntryUiStore.getState().setResourcesReady(false);
    if (mode === 'logout' && isAuthenticated) {
      // 로컬 상태는 즉시 정리하고 원격 로그아웃 응답은 별도 처리
      void logout();
    } else {
      useGamePhaseStore.getState().backToEntry();
      useSceneStore.getState().setCurrentScene('ENTRY');
    }

    // Entry 화면 반영 후 전환 오버레이 제거
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    setEntryTransition(null);
    entryTransitionRef.current = false;
  };

  useEffect(() => {
    const openMobileSettings = () => {
      if (hidden || !isMobileBrowser()) return;
      setTab('controls');
      setOpenedScene(currentScene);
    };
    window.addEventListener('mobile-controls-open-settings', openMobileSettings);
    return () => window.removeEventListener('mobile-controls-open-settings', openMobileSettings);
  }, [currentScene, hidden]);

  useEffect(() => {
    const canOpenMenu = () => {
      const loading = useLoadingStore.getState();
      return usePlayerDeathStore.getState().status !== 'dead'
        && loading.playerSpawnStatus !== 'resolving'
        && loading.playerSpawnStatus !== 'failed'
        && loading.isTransitionComplete
        && !HIDDEN_SCENES.has(useSceneStore.getState().currentScene)
        && !entryTransitionRef.current
        && document.visibilityState === 'visible'
        && !progressionBlocksInput();
    };
    const menuInput = createEscapeMenuInput(document.pointerLockElement instanceof HTMLCanvasElement);
    menuInputRef.current = menuInput;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat || event.defaultPrevented) return;
      if (!menuInput.escapeDown(!!document.pointerLockElement, canOpenMenu())) return;
      event.preventDefault();
      handleEscape();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Escape') menuInput.escapeUp();
    };
    const onPointerLockChange = () => {
      const currentPointerLockElement = document.pointerLockElement;
      if (menuInput.pointerLockChanged(currentPointerLockElement instanceof HTMLCanvasElement, canOpenMenu())) {
        setOpenedScene(useSceneStore.getState().currentScene);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp, true);
    const unsubscribeProgression = useProgressionStore.subscribe(state => {
      if (state.open) {
        menuInput.invalidateLockSession();
        setOpenedScene(null);
      }
    });
    document.addEventListener('pointerlockchange', onPointerLockChange);
    return () => {
      unsubscribeProgression();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp, true);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      menuInputRef.current = null;
    };
  }, []);

  useEffect(() => {
    const resumeRequest = resumeRequestRef;
    let awaitingRespawn = usePlayerDeathStore.getState().status === 'dead';
    const resetResume = () => {
      resumeRequest.current++;
      resumePendingRef.current = false;
      setResumePending(false);
      setResumePrompt(false);
      setResumeError('');
    };
    const showRespawnResume = () => {
      if (awaitingRespawn && usePlayerDeathStore.getState().status === 'alive'
        && useLoadingStore.getState().playerSpawnStatus === 'ready') {
        awaitingRespawn = false;
        if (!isMobileBrowser()) setResumePrompt(true);
      }
    };
    const unsubscribeDeath = usePlayerDeathStore.subscribe((state, previous) => {
      if (state.status === 'dead' && previous.status !== 'dead') {
        awaitingRespawn = true;
        resetResume();
        menuInputRef.current?.invalidateLockSession();
        setOpenedScene(null);
      }
      showRespawnResume();
    });
    const unsubscribeLoading = useLoadingStore.subscribe((state, previous) => {
      if (
        state.playerSpawnStatus !== previous.playerSpawnStatus
        || (!state.isTransitionComplete && previous.isTransitionComplete)
      ) {
        resetResume();
        menuInputRef.current?.invalidateLockSession();
        setOpenedScene(null);
      }
      showRespawnResume();
    });
    const unsubscribeScene = useSceneStore.subscribe((state, previous) => {
      if (state.currentScene !== previous.currentScene) {
        awaitingRespawn = false;
        resetResume();
        menuInputRef.current?.invalidateLockSession();
        setOpenedScene(null);
      }
    });
    return () => {
      unsubscribeDeath();
      unsubscribeLoading();
      unsubscribeScene();
      resumeRequest.current++;
    };
  }, []);

  if (entryTransition) {
    return <LoadingScreen presentationOnly />;
  }

  if (hidden || progressionOpen) return null;
  if (!open) return resumePrompt ? (
    <div ref={dialogRef} tabIndex={-1} className="escape-menu escape-menu--resume" role="dialog" aria-modal="true" aria-label="게임 복귀"
      onPointerDown={event => event.stopPropagation()} onMouseDown={event => event.stopPropagation()}
      onMouseUp={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
      <div className="settings-page">
        <p>리스폰이 완료되었습니다. 클릭하면 게임을 계속합니다.</p>
        {resumeError && <p role="alert">{resumeError}</p>}
        <button className="settings-resume" type="button" disabled={resumePending} onClick={() => void resume()}>
          {resumePending ? '마우스 잠금 중…' : '게임으로 돌아가기'}
        </button>
      </div>
    </div>
  ) : null;
  const titles = {
    general: ['게임', '게임으로 돌아가거나 기본 조작을 확인합니다.'],
    graphics: ['화면', '행성의 품질과 렌더링 효과를 설정합니다.'],
    audio: ['소리', '음악과 효과음의 크기를 설정합니다.'],
    controls: ['조작', isMobileBrowser() ? '시점 감도와 터치 버튼 배치를 설정합니다.' : '마우스 감도와 시점 방향을 설정합니다.'],
    user: ['유저', '계정 정보를 확인하거나 로그인 상태를 변경합니다.'],
  } as const;

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="escape-menu"
      role="dialog"
      aria-modal="true"
      aria-label="게임 메뉴"
      onPointerDown={event => event.stopPropagation()}
      onMouseDown={event => event.stopPropagation()}
      onMouseUp={event => event.stopPropagation()}
      onClick={(event) => {
        if (event.target === event.currentTarget) resume();
      }}
    >
      <div className="escape-menu__panel">
        <aside className="escape-menu__sidebar">
          <div className="escape-menu__brand">
            <img className="escape-menu__brand-logo" src="/assets/brand/planet-logo.svg" alt="" aria-hidden="true" />
            <div>
              <strong>PLANET</strong>
              <small>SETTINGS</small>
            </div>
          </div>
          <nav role="tablist" aria-label="설정 탭">
            <button type="button" role="tab" aria-selected={tab === 'general'} onClick={() => setTab('general')}><span>01</span> 게임</button>
            <button type="button" role="tab" aria-selected={tab === 'graphics'} onClick={() => setTab('graphics')}><span>02</span> 화면</button>
            <button type="button" role="tab" aria-selected={tab === 'audio'} onClick={() => setTab('audio')}><span>03</span> 소리</button>
            <button type="button" role="tab" aria-selected={tab === 'controls'} onClick={() => setTab('controls')}><span>04</span> 조작</button>
            <button type="button" role="tab" aria-selected={tab === 'user'} onClick={() => setTab('user')}><span>05</span> 유저</button>
          </nav>
          {!isMobileBrowser() && <p className="escape-menu__hint"><kbd>ESC</kbd> 눌러서 돌아가기</p>}
        </aside>

        <main className="escape-menu__content">
          <header className="escape-menu__header">
            <div><h2>{titles[tab][0]}</h2><p>{titles[tab][1]}</p></div>
            <button className="escape-menu__close" type="button" onClick={resume} aria-label="설정 닫기">×</button>
          </header>
          {resumeError && <p role="alert">{resumeError}</p>}
          <div className="escape-menu__body" role="tabpanel">
            {tab === 'general' && (
              <section className="settings-page general-settings">
                <div className="settings-intro">
                  <div><span className="settings-eyebrow">EXPLORATION</span><h3>다시, 행성으로</h3><p>준비가 되면 탐험을 이어가세요.</p></div>
                  <button className="settings-resume" type="button" onClick={resume}>게임으로 돌아가기 <span aria-hidden="true">↗</span></button>
                </div>
                <div className="settings-row general-settings__unstuck">
                  <span className="settings-row__copy"><strong>캐릭터가 끼었나요?</strong><small>리스폰 화면에서 새 위치로 다시 시작할 수 있습니다.</small></span>
                  <button type="button" onClick={handleRespawn}>리스폰하기</button>
                </div>
                {isMobileBrowser() ? <div className="settings-row"><span className="settings-row__copy"><strong>터치 조작</strong><small>조작 탭에서 모바일 버튼 위치를 변경할 수 있습니다.</small></span><button type="button" className="mobile-layout-open" onClick={() => setTab('controls')}>조작 설정</button></div> : <>
                <div className="settings-section-heading"><h3>기본 조작</h3><span>KEYBOARD</span></div>
                <div className="settings-list controls-grid">
                  <div className="settings-row"><span className="settings-row__copy"><strong>이동</strong><small>행성 표면을 이동합니다.</small></span><span className="settings-keyboard"><kbd>W</kbd><span><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span></span></div>
                  <div className="settings-row"><span className="settings-row__copy"><strong>대시</strong><small>빠르게 가속합니다.</small></span><kbd>{PLAYER_CONTROL_BINDINGS.boost.label}</kbd></div>
                  <div className="settings-row"><span className="settings-row__copy"><strong>엎드리기</strong><small>자세를 낮춥니다.</small></span><kbd>{PLAYER_CONTROL_BINDINGS.prone.label}</kbd></div>
                  {currentScene === 'EMBER_PLANET' && <>
                    <div className="settings-row"><span className="settings-row__copy"><strong>무기 선택</strong><small>소총 · 권총 · 수류탄을 선택합니다.</small></span><span><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd></span></div>
                    <div className="settings-row"><span className="settings-row__copy"><strong>발사 / 투척</strong><small>수류탄은 누른 뒤 놓으면 던집니다.</small></span><kbd>좌클릭</kbd></div>
                    <div className="settings-row"><span className="settings-row__copy"><strong>조준 / 재장전</strong></span><span><kbd>우클릭</kbd> <kbd>R</kbd></span></div>
                  </>}
                  <div className="settings-row"><span className="settings-row__copy"><strong>메뉴</strong><small>설정 화면을 열고 닫습니다.</small></span><kbd>ESC</kbd></div>
                </div>
                </>}
              </section>
            )}
            {tab === 'graphics' && <ScreenSettingsPanel />}
            {tab === 'audio' && <AudioSettingsPanel />}
            {tab === 'controls' && <ControlsSettingsPanel />}
            {tab === 'user' && (
              <section className="settings-page account-settings">
                <div className="account-settings__profile">
                  <div className="account-settings__avatar" aria-hidden={!user?.photoURL}>
                    {user?.photoURL ? <img src={user.photoURL} alt="" /> : <span>{(user?.displayName || user?.email || 'G').charAt(0).toUpperCase()}</span>}
                  </div>
                  <div>
                    <span className="settings-eyebrow">ACCOUNT</span>
                    <h3>{isAuthenticated ? (user?.displayName || '플레이어') : '게스트 플레이어'}</h3>
                    <p>{isAuthenticated ? (user?.email || '로그인된 계정') : '현재 로그인하지 않은 상태입니다.'}</p>
                  </div>
                  <span className={`account-settings__status${isAuthenticated ? ' is-online' : ''}`}>
                    {isAuthenticated ? '로그인됨' : '게스트'}
                  </span>
                </div>
                <div className="account-settings__action">
                  <div>
                    <strong>{isAuthenticated ? '계정에서 로그아웃' : '계정으로 로그인'}</strong>
                    <p>{isAuthenticated ? '현재 세션을 종료하고 Entry 화면으로 돌아갑니다.' : 'Entry 화면으로 돌아가 계정에 로그인합니다.'}</p>
                  </div>
                  <button type="button" onClick={() => void moveToEntry(isAuthenticated ? 'logout' : 'login')}>
                    {isAuthenticated ? '로그아웃' : '로그인'} <span aria-hidden="true">→</span>
                  </button>
                </div>
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
