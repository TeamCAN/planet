import { useEffect, useRef, useState } from 'react';
import { useProgress } from '@react-three/drei';
import '@/features/ui/styles/loading-screen.css';
import { useLoadingStore } from '../stores/useLoadingStore';
import { useEntryUiStore } from '@/scenes/stores/useEntryUiStore';

type LoadingPhase = 'resources' | 'terrain' | 'physics' | 'shaders' | 'finalizing';

const PHASE_ORDER: Record<LoadingPhase, number> = {
  resources: 0,
  terrain: 1,
  physics: 2,
  shaders: 3,
  finalizing: 4,
};

const PHASE_BASE_PROGRESS: Record<LoadingPhase, number> = {
  resources: 0,
  terrain: 20,
  physics: 60,
  shaders: 90,
  finalizing: 100,
};

const SETTLE_MS = 250;
const FADE_MS = 3000;
const MIN_VISIBLE_MS = 600;

const PHASE_LABEL: Record<LoadingPhase, string> = {
  resources: 'INITIALIZING ORBIT',
  terrain: 'FORMING TERRAIN',
  physics: 'CALIBRATING WORLD',
  shaders: 'PREPARING ATMOSPHERE',
  finalizing: 'ARRIVAL READY',
};

export default function LoadingScreen({
  lobby = false,
  headless = false,
  presentationOnly = false,
  worldReady = true,
  waitForPlayer = false,
}: {
  lobby?: boolean;
  headless?: boolean;
  /** 기존 로딩 화면을 전환 오버레이로만 표시하고 월드 로딩 상태는 변경하지 않습니다. */
  presentationOnly?: boolean;
  worldReady?: boolean;
  waitForPlayer?: boolean;
}) {
  const { active, progress, total } = useProgress();
  const shaderStatus = useLoadingStore((state) => state.shaderStatus);
  const playerSpawnStatus = useLoadingStore((state) => state.playerSpawnStatus);
  const geometryProgress = useLoadingStore((state) => state.geometryProgress);
  const sceneProgress = useLoadingStore((state) => state.sceneProgress);
  const gpuPreparationCompleted = useLoadingStore((state) => state.gpuPreparationCompleted);
  const gpuPreparationTotal = useLoadingStore((state) => state.gpuPreparationTotal);
  const setTransitionComplete = useLoadingStore((state) => state.setTransitionComplete);
  const setWorldRevealActive = useLoadingStore((state) => state.setWorldRevealActive);
  const lobbyResourcesReady = useEntryUiStore((state) => state.resourcesReady);
  const [visible, setVisible] = useState(() => !(lobby && lobbyResourcesReady));
  const [fading, setFading] = useState(false);
  const [, setDisplayedProgress] = useState(0);
  const [displayedPhase, setDisplayedPhase] = useState<LoadingPhase>('resources');
  const displayedProgressRef = useRef(0);
  const targetProgressRef = useRef(0);
  const mountedAt = useRef(0);

  const resourceProgress = total === 0
    ? geometryProgress > 0 ? 100 : 0
    : Math.min(100, Math.max(0, progress));
  const resourcesComplete = !active && resourceProgress >= 100;
  const geometryComplete = geometryProgress >= 100;
  const sceneComplete = sceneProgress >= 100;
  const shadersComplete = shaderStatus === 'complete';
  const gpuPreparationProgress = gpuPreparationTotal > 0
    ? gpuPreparationCompleted / gpuPreparationTotal * 100
    : 0;

  const isLoading = lobby
    ? !lobbyResourcesReady
    : !resourcesComplete || !geometryComplete || !sceneComplete || !shadersComplete
      || playerSpawnStatus === 'resolving'
      || !worldReady || (waitForPlayer && playerSpawnStatus !== 'ready');

  const actualProgress =
    resourceProgress * 0.2 +
    geometryProgress * 0.4 +
    sceneProgress * 0.3 +
    (shadersComplete ? 10 : gpuPreparationProgress * 0.1);
  const nextProgress = Math.min(100, Math.max(0, Math.round(actualProgress)));
  const nextPhase: LoadingPhase = shadersComplete
    ? 'finalizing'
    : shaderStatus === 'compiling'
      ? 'shaders'
      : !resourcesComplete
        ? 'resources'
        : !geometryComplete
          ? 'terrain'
          : 'physics';

  useEffect(() => {
    if (presentationOnly) return;
    if (mountedAt.current === 0) mountedAt.current = performance.now();

    if (isLoading) {
      // 이미 입장이 끝난 뒤 시작된 지연 로딩은 플레이어 물리를 다시 동결하지 않음
      if (!visible) return;
      if (!lobby) setWorldRevealActive(false);
      setTransitionComplete(false);
      const resetFrame = requestAnimationFrame(() => setFading(false));
      return () => cancelAnimationFrame(resetFrame);
    }

    if (headless) {
      setTransitionComplete(true);
      const closeFrame = requestAnimationFrame(() => setVisible(false));
      return () => cancelAnimationFrame(closeFrame);
    }

    if (!visible) return;

    const elapsed = performance.now() - mountedAt.current;
    const closeDelay = SETTLE_MS + Math.max(0, MIN_VISIBLE_MS - elapsed);
    let removeTimer = 0;
    const settleTimer = window.setTimeout(() => {
      if (!lobby) setWorldRevealActive(true);
      setFading(true);
      removeTimer = window.setTimeout(() => {
        setTransitionComplete(true);
        setVisible(false);
      }, FADE_MS);
    }, closeDelay);

    return () => {
      window.clearTimeout(settleTimer);
      window.clearTimeout(removeTimer);
    };
  }, [headless, isLoading, lobby, presentationOnly, setTransitionComplete, setWorldRevealActive, visible]);

  useEffect(() => {
    targetProgressRef.current = Math.max(targetProgressRef.current, nextProgress);
  }, [nextProgress]);

  useEffect(() => {
    if (!visible) return;

    let frame = 0;
    let previousTime = performance.now();

    const update = (time: number) => {
      const elapsedSeconds = Math.min(0.1, (time - previousTime) / 1000);
      previousTime = time;
      const current = displayedProgressRef.current;
      const target = targetProgressRef.current;
      const next = Math.min(target, current + elapsedSeconds * 120);

      displayedProgressRef.current = Math.max(displayedProgressRef.current, next);
      setDisplayedProgress((displayed) => Math.max(displayed, next));
      frame = requestAnimationFrame(update);
    };

    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [visible]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setDisplayedPhase((current) => {
        if (PHASE_ORDER[nextPhase] <= PHASE_ORDER[current]) return current;
        const phaseBase = PHASE_BASE_PROGRESS[nextPhase];
        displayedProgressRef.current = Math.max(displayedProgressRef.current, phaseBase);
        targetProgressRef.current = Math.max(targetProgressRef.current, phaseBase);
        setDisplayedProgress((displayed) => Math.max(displayed, phaseBase));
        return nextPhase;
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [nextPhase]);

  if (headless || (!presentationOnly && !visible)) return null;

  return (
    <div className={`planet-loader${fading && !isLoading ? ' planet-loader--fade' : ''}`} role="status" aria-live="polite">
      <div className="planet-loader__backdrop" aria-hidden="true" />
      <main className="planet-loader__content">
        <img className="planet-loader__logo" src="/assets/brand/planet-logo.svg" alt="" aria-hidden="true" />
        <h1 className="planet-loader__title">PLANET</h1>
        <div className="planet-loader__loading-label">
          <span className="planet-loader__spinner" aria-hidden="true" />
          <strong>LOADING</strong>
          <span className="planet-loader__dots" aria-hidden="true"><i /><i /><i /></span>
        </div>
        <span className="planet-loader__phase">{PHASE_LABEL[displayedPhase]}</span>
      </main>
    </div>
  );
}
