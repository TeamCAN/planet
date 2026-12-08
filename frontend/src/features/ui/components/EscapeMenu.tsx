import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { requestCameraPointerLock } from '@/features/camera/requestCameraPointerLock';
import ScreenSettingsPanel from '@/features/ui/components/ScreenSettingsPanel';
import AudioSettingsPanel from '@/features/ui/components/AudioSettingsPanel';
import ControlsSettingsPanel from '@/features/ui/components/ControlsSettingsPanel';
import LoadingScreen from '@/features/ui/components/LoadingScreen';
import { useAuth } from '@/features/accounts/auth/hooks/useAuth';
import { useAuthStore } from '@/features/accounts/auth/stores/useAuthStore';
import { useSettingsSyncStore } from '@/features/accounts/settings/stores/useSettingsSyncStore';
import SettingsSyncStatus from '@/features/accounts/settings/components/SettingsSyncStatus';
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
import { getIdToken } from '@/features/accounts/auth/services/authService';
import { apiBaseUrl } from '@/global/utils/backendOrigin';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';

const HIDDEN_SCENES = new Set(['ENTRY', 'PLANET_SELECT', 'SESSION_SELECT']);

export default function EscapeMenu() {
  const progressionOpen = useProgressionStore(state => state.open);
  const currentScene = useSceneStore((state) => state.currentScene);
  const isTransitionComplete = useLoadingStore((state) => state.isTransitionComplete);
  const playerSpawnStatus = useLoadingStore((state) => state.playerSpawnStatus);
  const [openedScene, setOpenedScene] = useState<string | null>(null);
  const user = useAuthStore((state) => state.user);
  const connectedPlayers = Object.keys(useNameTagStore((state) => state.nameTags));
  const nameTags = useNameTagStore((state) => state.nameTags);
  const [reportStatus, setReportStatus] = useState('');
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const settingsSync = useSettingsSyncStore(state => state.status);
  const guestName = useGamePhaseStore(state => state.guestInfo?.guestName);
  const { logout } = useAuth();
  const [tab, setTab] = useState<'general' | 'graphics' | 'audio' | 'controls' | 'user'>('general');
  const [entryTransition, setEntryTransition] = useState<'login' | 'logout' | null>(null);
  const [resumeError, setResumeError] = useState('');
  const resumeRequestRef = useRef(0);
  const resumePendingRef = useRef(false);
  const entryTransitionRef = useRef(false);
  const menuInputRef = useRef<ReturnType<typeof createEscapeMenuInput> | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const isDead = usePlayerDeathStore((state) => state.status === 'dead');
  const hidden = isDead || playerSpawnStatus === 'resolving' || playerSpawnStatus === 'failed' || HIDDEN_SCENES.has(currentScene) || !isTransitionComplete;
  const open = openedScene === currentScene;
  const focusMode = hidden || progressionOpen || entryTransition ? null : open ? 'menu' : null;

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
    useCameraUiStore.setState({ menuOpen: open, transitioning: entryTransition !== null });
  }, [open, entryTransition]);
  useEffect(() => () => {
    useCameraUiStore.setState({ menuOpen: false, transitioning: false });
  }, []);

  const resume = async () => {
    if (resumePendingRef.current || hidden || progressionBlocksInput() || entryTransitionRef.current) return;
    if (isMobileBrowser()) {
      setOpenedScene(null);
      return;
    }
    const canvas = getActiveCameraCanvas();
    if (!canvas) {
      setResumeError('게임 화면이 준비되지 않았습니다. 잠시 후 다시 눌러 주세요.');
      return;
    }
    const request = ++resumeRequestRef.current;
    resumePendingRef.current = true;
    setResumeError('');
    const result = await requestCameraPointerLock(canvas, 'resume');
    if (request !== resumeRequestRef.current) return;
    resumePendingRef.current = false;
    if (result === 'locked' && getActiveCameraCanvas() === canvas) {
      setOpenedScene(null);
    } else {
      setResumeError('마우스를 잠그지 못했습니다. 게임으로 돌아가기를 다시 눌러 주세요.');
    }
  };

  const handleEscape = useEffectEvent(() => {
    if (open) {
      resumeRequestRef.current++;
      resumePendingRef.current = false;
      setResumeError('');
      menuInputRef.current?.invalidateLockSession();
      useCameraUiStore.setState({ menuOpen: false });
      setOpenedScene(null);
      if (document.pointerLockElement) document.exitPointerLock();
    }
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

  const reportPlayer = async (uid: string) => {
    if (!isAuthenticated || !user) { setReportStatus('신고하려면 로그인해 주세요.'); return; }
    const reason = window.prompt('신고 사유를 입력해 주세요.');
    if (!reason?.trim()) return;
    const details = window.prompt('상세 내용을 입력해 주세요. (선택)') ?? '';
    try {
      const response = await fetch(`${apiBaseUrl}/api/reports`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await getIdToken()}` }, body: JSON.stringify({ targetUid: uid, targetName: nameTags[uid]?.displayName ?? uid, reason: reason.trim(), details }) });
      if (!response.ok) { const body = await response.json().catch(() => null); throw new Error(body?.message ?? '신고를 접수하지 못했습니다.'); }
      setReportStatus('신고가 접수되었습니다.');
    } catch (error) { setReportStatus(error instanceof Error ? error.message : '신고 접수 실패'); }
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
    const resetResume = () => {
      resumeRequest.current++;
      resumePendingRef.current = false;
      setResumeError('');
    };
    const unsubscribeDeath = usePlayerDeathStore.subscribe((state, previous) => {
      if (state.status === 'dead' && previous.status !== 'dead') {
        resetResume();
        menuInputRef.current?.invalidateLockSession();
        setOpenedScene(null);
      }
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
    });
    const unsubscribeScene = useSceneStore.subscribe((state, previous) => {
      if (state.currentScene !== previous.currentScene) {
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
  if (!open) return null;
  const titles = { general: '게임', graphics: '화면', audio: '소리', controls: '조작', user: '유저' } as const;

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      onPointerDown={event => event.stopPropagation()}
      onMouseDown={event => event.stopPropagation()}
      onMouseUp={event => event.stopPropagation()}
      className={`escape-menu${currentScene === 'EMBER_PLANET' ? ' escape-menu--ember' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="게임 메뉴"
      onClick={(event) => {
        if (event.target === event.currentTarget) resume();
      }}
    >
      <div className="escape-menu__panel">
        <aside className="escape-menu__sidebar">
          <div className="escape-menu__brand">
            <img className="escape-menu__brand-logo" src="/assets/brand/planet-logo.svg" alt="" aria-hidden="true" />
            <strong>PLANET</strong>
          </div>
          <nav role="tablist" aria-label="설정 탭">
            <button type="button" role="tab" aria-selected={tab === 'general'} onClick={() => setTab('general')}>게임</button>
            <button type="button" role="tab" aria-selected={tab === 'graphics'} onClick={() => setTab('graphics')}>화면</button>
            <button type="button" role="tab" aria-selected={tab === 'audio'} onClick={() => setTab('audio')}>소리</button>
            <button type="button" role="tab" aria-selected={tab === 'controls'} onClick={() => setTab('controls')}>조작</button>
            <button type="button" role="tab" aria-selected={tab === 'user'} onClick={() => setTab('user')}>유저</button>
          </nav>
          <button className="escape-menu__close" type="button" onClick={resume} aria-label="설정 닫기">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </aside>

        <main className="escape-menu__content">
          <header className="escape-menu__header">
            <h2>{titles[tab]}</h2>
          </header>
          {resumeError && <p role="alert">{resumeError}</p>}
          <div className="escape-menu__body" role="tabpanel">
            {tab === 'general' && (
              <section className="settings-page general-settings">
                <div className="general-settings__actions">
                  <button className="settings-resume" type="button" onClick={resume}>게임으로 돌아가기 <span aria-hidden="true">↗</span></button>
                  <button className="general-settings__respawn" type="button" onClick={handleRespawn}>리스폰하기</button>
                </div>
                {isMobileBrowser() ? <div className="settings-row"><span className="settings-row__copy"><strong>터치 조작</strong></span><button type="button" className="mobile-layout-open" onClick={() => setTab('controls')}>조작 설정</button></div> : <>
                <div className="settings-list controls-grid">
                  <div className="settings-row"><span className="settings-row__copy"><strong>이동</strong></span><span className="settings-keyboard"><kbd>W</kbd><span><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span></span></div>
                  <div className="settings-row"><span className="settings-row__copy"><strong>대시</strong></span><kbd>{PLAYER_CONTROL_BINDINGS.boost.label}</kbd></div>
                  <div className="settings-row"><span className="settings-row__copy"><strong>엎드리기</strong></span><kbd>{PLAYER_CONTROL_BINDINGS.prone.label}</kbd></div>
                  {currentScene === 'EMBER_PLANET' && <>
                    <div className="settings-row"><span className="settings-row__copy"><strong>무기 선택</strong></span><span><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd></span></div>
                    <div className="settings-row"><span className="settings-row__copy"><strong>발사 / 투척</strong></span><kbd>좌클릭</kbd></div>
                    <div className="settings-row"><span className="settings-row__copy"><strong>조준 / 재장전</strong></span><span><kbd>우클릭</kbd> <kbd>R</kbd></span></div>
                  </>}
                  <div className="settings-row"><span className="settings-row__copy"><strong>메뉴</strong></span><kbd>ESC</kbd></div>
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
                    {user?.photoURL ? <img src={user.photoURL} alt="" /> : <span>{(user?.displayName || guestName || user?.email || 'G').charAt(0).toUpperCase()}</span>}
                  </div>
                  <div>
                    <h3>{isAuthenticated ? (user?.displayName || '플레이어') : (guestName || '게스트 플레이어')}</h3>
                  </div>
                  <span className={`account-settings__status${isAuthenticated ? ' is-online' : ''}`}>
                    {isAuthenticated ? '로그인됨' : '게스트'}
                  </span>
                </div>
                <div className="account-settings__details">
                  <div className="account-settings__detail"><span>접속 방식</span><strong>{isAuthenticated ? '계정 로그인' : '게스트'}</strong></div>
                  <div className="account-settings__detail"><span>설정 저장</span><strong>{!isAuthenticated ? '이 기기에 저장' : ({ loading: '확인 중', synced: '서버 저장 완료', pending: '저장 대기', saving: '서버 저장 중', offline: '연결 대기', error: '저장 확인 필요' } as const)[settingsSync]}</strong></div>
                  {user?.email && <div className="account-settings__detail account-settings__detail--wide"><span>이메일</span><strong>{user.email}</strong></div>}
                </div>
                <div className="account-settings__actions">
                  <button className="account-settings__session-action" type="button" onClick={() => void moveToEntry(isAuthenticated ? 'logout' : 'login')}>
                    {isAuthenticated ? '로그아웃' : '로그인'} <span aria-hidden="true">→</span>
                  </button>
                </div>
                <SettingsSyncStatus />
                {connectedPlayers.length > 0 && <section className="account-settings__details"><h3>현재 방 플레이어 신고</h3>{connectedPlayers.filter(uid => uid !== user?.uid).map(uid => <div className="account-settings__detail" key={uid}><span>{nameTags[uid]?.displayName ?? uid.slice(0, 10)}</span><button type="button" disabled={!isAuthenticated} onClick={() => void reportPlayer(uid)}>신고</button></div>)}{reportStatus && <p role="status">{reportStatus}</p>}</section>}
                {user?.role === 'admin' && <div className="account-settings__actions"><a href="/admin">어드민 페이지 열기 →</a></div>}
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
