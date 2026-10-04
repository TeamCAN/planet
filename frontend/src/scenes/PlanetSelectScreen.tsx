import { usePlanetReturnStore } from '@/scenes/stores/usePlanetReturnStore';
import { useCallback, useEffect, useRef, useState } from "react";
import HtmlButton from "@/features/ui/components/HtmlButton";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import { useEntryUiStore } from "@/scenes/stores/useEntryUiStore";
import "@/features/ui/styles/planet-select-screen.css";
import { setEntryPlanetMotionTarget, waitForEntryPlanetMotion } from "@/scenes/entry/entryPlanetTransitionState";
import { planPlayerSpawn } from "@/features/spawn/playerSpawn";
import { getNetworkSpawnPlayers } from '@/features/spawn/getNetworkSpawnPlayers';
import { useSpawnStore } from "@/features/spawn/stores/useSpawnStore";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import LoadingScreen from "@/features/ui/components/LoadingScreen";
import { useLoadingStore } from "@/features/ui/stores/useLoadingStore";
import { waitForLandingResources } from '@/scenes/entry/landingReadiness';
import { paceLoadingTasks, yieldToLoadingTask } from '@/global/utils/loadingScheduler';
import { sound } from '@/features/audio/sound';
import { beginLoadingSegment, cancelLoadingSegment, endLoadingSegment, markLoading } from '@/global/utils/loadingMetrics';

type PlanetOption = {
  scene: string;
  name: string;
  subtitle: string;
  description: string;
  theme: "snow" | "ember" | "violet";
  locked: boolean;
};

const PLANETS: readonly PlanetOption[] = [
  {
    scene: "PLANET",
    name: "Snow Planet",
    subtitle: "Competition",
    description: "Roll the Snow!",
    theme: "snow",
    locked: false,
  },
  {
    scene: "EMBER_PLANET",
    name: "Ember Planet",
    subtitle: "Survival",
    description: "Kill enemy with gun",
    theme: "ember",
    locked: false,
  },
  {
    scene: "VIOLET_PLANET",
    name: "Violet Planet",
    subtitle: "Locked",
    description: "Planet access is currently locked.",
    theme: "violet",
    locked: true,
  },
];

function waitForPlanetAccess(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => { window.clearTimeout(timeout); unsubscribe(); signal.removeEventListener('abort', abort); };
    const abort = () => { cleanup(); reject(new Error('Planet entry cancelled')); };
    const check = () => {
      const network = useNetworkStore.getState();
      if (signal.aborted) return abort();
      if (!network.connectionCheckComplete || network.connectionState === 'connecting') return;
      if (network.connectionState === 'disconnected'
        || (network.roomId && network.initialSyncRoomId === network.roomId)) {
        cleanup();
        resolve();
      }
    };
    const unsubscribe = useNetworkStore.subscribe(check);
    const timeout = window.setTimeout(() => { cleanup(); reject(new Error('Session connection timed out')); }, 20000);
    signal.addEventListener('abort', abort, { once: true });
    check();
  });
}

export default function PlanetSelectScreen({ active = true }: { active?: boolean }) {
  const setCurrentScene = useSceneStore((state) => state.setCurrentScene);
  const selectedIndex = useEntryUiStore((state) => state.selectedPlanetIndex);
  const pendingIndex = useEntryUiStore((state) => state.pendingPlanetIndex);
  const requestPlanetIndex = useEntryUiStore((state) => state.requestPlanetIndex);
  const setPhase = useEntryUiStore((state) => state.setPhase);
  const phase = useEntryUiStore((state) => state.phase);
  const previewReady = useEntryUiStore((state) => state.previewReady);
  const [loadingVisible, setLoadingVisible] = useState(() => !previewReady);
  const completeLoading = useCallback(() => {
    endLoadingSegment('select');
    endLoadingSegment('restore');
    setLoadingVisible(false);
  }, []);
  const resetTransition = useEntryUiStore((state) => state.resetTransition);
  const [isLaunching, setIsLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const launchAbortRef = useRef<AbortController | null>(null);
  const releasePacingRef = useRef<(() => void) | null>(null);
  const plannedRoomIdRef = useRef<string | undefined>(undefined);
  const plannedSpawnRequestIdRef = useRef<number | undefined>(undefined);
  useEffect(() => () => {
    launchAbortRef.current?.abort();
    releasePacingRef.current?.();
  }, []);
  const selectedPlanet = PLANETS[selectedIndex] ?? PLANETS[0];
  const returning = usePlanetReturnStore(state => state.phase !== 'idle');
  const busy = isLaunching || returning;
  const flightStarted = isLaunching && phase === "launching";

  useEffect(() => {
    if (!active) return;
    const resetTimer = window.setTimeout(() => {
      setIsLaunching(false);
      setPhase("idle");
    }, 0);
    return () => window.clearTimeout(resetTimer);
  }, [active, setPhase]);

  // 미리보기가 아직 준비되지 않은 행성은 빈 모델 대신 준비가 끝난 뒤 전환된다
  const moveSelection = (direction: -1 | 1) => {
    if (busy) return;
    const from = pendingIndex ?? selectedIndex;
    requestPlanetIndex((from + direction + PLANETS.length) % PLANETS.length);
  };
  const waitingForPreview = pendingIndex !== null;

  const handleSelect = async () => {
    if (selectedPlanet.locked || busy || waitingForPreview) return;
    const preparingSnow = selectedPlanet.scene === 'PLANET';
    beginLoadingSegment('landing', { planet: selectedPlanet.theme });
    setIsLaunching(true);
    setLaunchError(null);
    const controller = new AbortController();
    launchAbortRef.current = controller;
    try {
      // 선택 화면의 대기 상태를 표시한 뒤 GPU·물리 준비 시작
      await yieldToLoadingTask();
      await yieldToLoadingTask();
      if (controller.signal.aborted) return;
      markLoading('select-yielded');
      if (preparingSnow) releasePacingRef.current = paceLoadingTasks();
      await waitForPlanetAccess(controller.signal);
      markLoading('planet-access-ready', { online: useNetworkStore.getState().connectionState !== 'disconnected' });
      if (selectedPlanet.scene === 'EMBER_PLANET') {
        void sound.play('planetEntry', { volume: 0.8 });
        useSpawnStore.getState().clearLandingPlan();
        markLoading('gameplay-scene-set');
        if (useSceneStore.getState().currentScene === 'PLANET_SELECT') setCurrentScene(selectedPlanet.scene);
        return;
      }
      while (!controller.signal.aborted) {
        await waitForPlanetAccess(controller.signal);
        const network = useNetworkStore.getState();
        if (!useSpawnStore.getState().landingPosition || plannedRoomIdRef.current !== network.roomId
          || plannedSpawnRequestIdRef.current !== network.spawnRequestId) {
          const planned = planPlayerSpawn(getNetworkSpawnPlayers(), Boolean(network.roomId && network.initialSyncRoomId === network.roomId));
          useEntryUiStore.getState().setResourcesReady(false);
          useSpawnStore.getState().setLandingPlan(planned);
          markLoading('landing-planned');
          plannedRoomIdRef.current = network.roomId;
          plannedSpawnRequestIdRef.current = network.spawnRequestId;
        }
        await waitForLandingResources(controller.signal);
        const current = useNetworkStore.getState();
        if (current.roomId === network.roomId && current.spawnRequestId === network.spawnRequestId
          && (current.connectionState === 'disconnected'
            || (current.connectionState === 'connected' && current.roomId && current.initialSyncRoomId === current.roomId))) break;
      }
      if (controller.signal.aborted) return;
      releasePacingRef.current?.();
      releasePacingRef.current = null;
      useLoadingStore.getState().setWorldRevealActive(false);
      markLoading('flight-start');
      setPhase("launching");
      const entryAudioPromise = sound.play('planetEntry', { volume: 0.8 });
      const motionVersion = setEntryPlanetMotionTarget("launch");
      await waitForEntryPlanetMotion(motionVersion, controller.signal);
      markLoading('flight-end');
      const entryAudio = await entryAudioPromise;
      if (entryAudio?.isPlaying) entryAudio.stop();
      markLoading('gameplay-scene-set');
      if (useSceneStore.getState().currentScene === 'PLANET_SELECT') setCurrentScene(selectedPlanet.scene);
    } catch (error) {
      cancelLoadingSegment('landing');
      if (!controller.signal.aborted) {
        console.error('행성 입장 준비 실패', error);
        setLaunchError(error instanceof Error && error.message === 'Session connection timed out'
          ? 'Could not join a session. Please try again.'
          : 'Planet entry failed. Please try again.');
        setIsLaunching(false);
        setPhase("idle");
      }
    } finally {
      releasePacingRef.current?.();
      releasePacingRef.current = null;
    }
  };

  const handleBackToEntry = () => {
    if (busy) return;
    cancelLoadingSegment('select');
    setEntryPlanetMotionTarget("entry");
    resetTransition();
    setPhase("idle");
    setCurrentScene("ENTRY");
  };

  return (
    <>
    {loadingVisible && (
      <LoadingScreen presentationOnly entered presentationReady={previewReady} onComplete={completeLoading} />
    )}
    <div
      className={`ps ps--${selectedPlanet.theme}${flightStarted ? " ps--launching" : ""} ${active ? "ps--active" : "ps--inactive"}`}
      aria-hidden={!active}
      inert={!active || returning || loadingVisible ? true : undefined}
    >
      <div className="ps__vignette" />
      <main className="ps__overlay">
        <header className="ps__header">
          <h1 className="ps__title">Choose Your Planet</h1>
        </header>

        <section className="ps__selector" aria-label="Planet destinations">
          <button
            className="ps__arrow"
            type="button"
            onClick={() => moveSelection(-1)}
            aria-label="Previous planet"
            disabled={busy}
          >
            <svg className="ps__arrow-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="m14.5 6.5-5.5 5.5 5.5 5.5" />
            </svg>
          </button>

          <div className="ps__planet-info">
            <p className="ps__kicker">{selectedPlanet.subtitle}</p>
            <h2 className="ps__planet-name">{selectedPlanet.name}</h2>
            <p className="ps__description">{selectedPlanet.description}</p>

            <div className="ps__dots" aria-hidden="true">
              {PLANETS.map((planet, index) => (
                <span
                  className={`ps__dot${index === selectedIndex ? " ps__dot--active" : ""}${planet.locked ? " ps__dot--locked" : ""}`}
                  key={planet.name}
                />
              ))}
            </div>
          </div>

          <button
            className="ps__arrow"
            type="button"
            onClick={() => moveSelection(1)}
            aria-label="Next planet"
            disabled={busy}
          >
            <svg className="ps__arrow-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />
            </svg>
          </button>
        </section>

        <div className="ps__actions">
          <HtmlButton
            variant="primary"
            size="md"
            type="button"
            onClick={handleSelect}
            disabled={selectedPlanet.locked || busy || waitingForPreview}
            aria-busy={isLaunching || waitingForPreview}
          >
            {selectedPlanet.locked && !waitingForPreview ? "Coming Soon" : flightStarted ? "Launching" : isLaunching || waitingForPreview ? "Please Wait" : "Select Planet"}
          </HtmlButton>

          <HtmlButton
            variant="text"
            size="sm"
            type="button"
            onClick={handleBackToEntry}
            disabled={busy}
          >
            Back to Entry
          </HtmlButton>
        </div>
        {launchError && <p className="ps__error" role="alert">{launchError}</p>}
      </main>

      {selectedPlanet.locked && <span className="ps__lock">LOCKED</span>}
      <span className="ps__version">v0.1.0 alpha</span>
    </div>
    </>
  );
}
