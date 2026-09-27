import { usePlanetReturnStore } from '@/scenes/stores/usePlanetReturnStore';
import { useEffect, useRef, useState } from "react";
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
import { waitForLandingResources } from '@/scenes/entry/landingReadiness';
import { scheduleLoadingTask, yieldToLoadingTask } from '@/global/utils/loadingScheduler';
import { sound } from '@/features/audio/sound';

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
    subtitle: "Open World",
    description: "A wide snowy planet with water, terrain, and free exploration.",
    theme: "snow",
    locked: false,
  },
  {
    scene: "EMBER_PLANET",
    name: "Ember Planet",
    subtitle: "Open World",
    description: "Explore an autumn planet of golden forests and drifting leaves.",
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
  const setSelectedIndex = useEntryUiStore((state) => state.setSelectedPlanetIndex);
  const setPhase = useEntryUiStore((state) => state.setPhase);
  const phase = useEntryUiStore((state) => state.phase);
  const previewReady = useEntryUiStore((state) => state.previewReady);
  const resetTransition = useEntryUiStore((state) => state.resetTransition);
  const [isLaunching, setIsLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const launchAbortRef = useRef<AbortController | null>(null);
  const plannedRoomIdRef = useRef<string | undefined>(undefined);
  const plannedSpawnRequestIdRef = useRef<number | undefined>(undefined);
  useEffect(() => () => launchAbortRef.current?.abort(), []);
  const roomId = useNetworkStore((state) => state.roomId);
  const initialSyncRoomId = useNetworkStore((state) => state.initialSyncRoomId);
  const spawnRequestId = useNetworkStore((state) => state.spawnRequestId);
  const selectedPlanet = PLANETS[selectedIndex] ?? PLANETS[0];
  const returning = usePlanetReturnStore(state => state.phase !== 'idle');
  const busy = isLaunching || returning;
  const flightStarted = isLaunching && phase === "launching";

  useEffect(() => {
    if (!active || !previewReady || isLaunching) return;
    return scheduleLoadingTask(() => {
      const network = useNetworkStore.getState();
      if (useSpawnStore.getState().landingPosition && plannedRoomIdRef.current === network.roomId && plannedSpawnRequestIdRef.current === network.spawnRequestId) return;
      useEntryUiStore.getState().setResourcesReady(false);
      useSpawnStore.getState().setLandingPlan(planPlayerSpawn(getNetworkSpawnPlayers(), Boolean(network.roomId && network.initialSyncRoomId === network.roomId)));
      plannedRoomIdRef.current = network.roomId;
      plannedSpawnRequestIdRef.current = network.spawnRequestId;
    });
  }, [active, previewReady, roomId, initialSyncRoomId, spawnRequestId, isLaunching]);

  useEffect(() => {
    if (!active) return;
    const resetTimer = window.setTimeout(() => {
      setIsLaunching(false);
      setPhase("idle");
    }, 0);
    return () => window.clearTimeout(resetTimer);
  }, [active, setPhase]);

  const moveSelection = (direction: -1 | 1) => {
    if (busy) return;
    setSelectedIndex((selectedIndex + direction + PLANETS.length) % PLANETS.length);
  };

  const handleSelect = async () => {
    if (selectedPlanet.locked || busy) return;
    setIsLaunching(true);
    setLaunchError(null);
    const controller = new AbortController();
    launchAbortRef.current = controller;
    try {
      // Select 대기 상태가 그려진 뒤 물리·근거리 눈·착륙 준비 시작
      await yieldToLoadingTask();
      await yieldToLoadingTask();
      if (controller.signal.aborted) return;
      await waitForPlanetAccess(controller.signal);
      if (selectedPlanet.scene === 'EMBER_PLANET') {
        void sound.play('planetEntry', { volume: 0.8 });
        useSpawnStore.getState().clearLandingPlan();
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
      setPhase("launching");
      const entryAudioPromise = sound.play('planetEntry', { volume: 0.8 });
      const motionVersion = setEntryPlanetMotionTarget("launch");
      await waitForEntryPlanetMotion(motionVersion, controller.signal);
      const entryAudio = await entryAudioPromise;
      if (entryAudio?.isPlaying) entryAudio.stop();
      await waitForPlanetAccess(controller.signal);
      if (useSceneStore.getState().currentScene === 'PLANET_SELECT') setCurrentScene(selectedPlanet.scene);
    } catch (error) {
      if (!controller.signal.aborted) {
        console.error('행성 입장 준비 실패', error);
        setLaunchError(error instanceof Error && error.message === 'Session connection timed out'
          ? 'Could not join a session. Please try again.'
          : 'Planet entry failed. Please try again.');
        setIsLaunching(false);
        setPhase("idle");
      }
    }
  };

  const handleBackToEntry = () => {
    if (busy) return;
    setEntryPlanetMotionTarget("entry");
    resetTransition();
    setPhase("idle");
    setCurrentScene("ENTRY");
  };

  if (!previewReady) return <LoadingScreen presentationOnly />;

  return (
    <div
      className={`ps ps--${selectedPlanet.theme}${flightStarted ? " ps--launching" : ""} ${active ? "ps--active" : "ps--inactive"}`}
      aria-hidden={!active}
      inert={!active || returning ? true : undefined}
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
            disabled={selectedPlanet.locked || busy}
            aria-busy={isLaunching}
          >
            {selectedPlanet.locked ? "Coming Soon" : flightStarted ? "Launching" : isLaunching ? "Please Wait" : "Select Planet"}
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
  );
}
