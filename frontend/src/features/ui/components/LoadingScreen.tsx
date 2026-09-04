import { useEffect, useRef, useState } from 'react';
import { useProgress } from '@react-three/drei';
import '@/features/ui/styles/loading-screen.css';
import { useLoadingStore } from '../stores/useLoadingStore';

type LoadingPhase = 'resources' | 'terrain' | 'physics' | 'shaders' | 'finalizing';

const PHASE_LABEL: Record<LoadingPhase, string> = {
  resources: 'Loading resources',
  terrain: 'Preparing terrain',
  physics: 'Building physics',
  shaders: 'Compiling shaders',
  finalizing: 'Finalizing',
};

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
const FADE_MS = 600;
const MIN_VISIBLE_MS = 600;

export default function LoadingScreen() {
  const { active, progress, item, loaded, total } = useProgress();
  const shaderStatus = useLoadingStore((state) => state.shaderStatus);
  const geometryStage = useLoadingStore((state) => state.geometryStage);
  const geometryProgress = useLoadingStore((state) => state.geometryProgress);
  const sceneProgress = useLoadingStore((state) => state.sceneProgress);
  const gpuPreparationCompleted = useLoadingStore((state) => state.gpuPreparationCompleted);
  const gpuPreparationTotal = useLoadingStore((state) => state.gpuPreparationTotal);
  const gpuPreparationLabel = useLoadingStore((state) => state.gpuPreparationLabel);
  const playerSpawnStatus = useLoadingStore((state) => state.playerSpawnStatus);
  const setTransitionComplete = useLoadingStore((state) => state.setTransitionComplete);
  const [visible, setVisible] = useState(true);
  const [fading, setFading] = useState(false);
  const [displayedProgress, setDisplayedProgress] = useState(0);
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
  const isLoading = !resourcesComplete
    || !geometryComplete
    || !sceneComplete
    || playerSpawnStatus === 'resolving'
    || !shadersComplete;

  const actualProgress =
    resourceProgress * 0.2 +
    geometryProgress * 0.4 +
    sceneProgress * 0.3 +
    (shadersComplete ? 10 : gpuPreparationProgress * 0.1);
  const nextProgress = Math.min(100, Math.max(0, Math.round(actualProgress)));
  const nextPhase: LoadingPhase = !resourcesComplete
    ? 'resources'
    : !geometryComplete
      ? 'terrain'
      : !sceneComplete || playerSpawnStatus === 'resolving'
        ? 'physics'
        : !shadersComplete
          ? 'shaders'
          : 'finalizing';

  useEffect(() => {
    if (mountedAt.current === 0) mountedAt.current = performance.now();

    if (isLoading) {
      // 이미 입장이 끝난 뒤 시작된 지연 로딩은 플레이어 물리를 다시 동결하지 않음
      if (!visible) return;
      setTransitionComplete(false);
      return;
    }

    if (!visible) return;

    const elapsed = performance.now() - mountedAt.current;
    const closeDelay = SETTLE_MS + Math.max(0, MIN_VISIBLE_MS - elapsed);
    let removeTimer = 0;
    const settleTimer = window.setTimeout(() => {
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
  }, [isLoading, setTransitionComplete, visible]);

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

  if (!visible) return null;

  const pct = Math.round(displayedProgress);
  const lastSegment = item ? item.split(/[\\/]/).pop() : '';
  const phaseDetail = displayedPhase === 'resources'
    ? lastSegment || (total > 0 ? `${loaded} / ${total}` : 'Discovering resources')
    : displayedPhase === 'terrain'
      ? geometryStage === 'checking-cache'
        ? 'Checking planet terrain cache'
        : geometryStage === 'loading-cache'
          ? `${Math.round(geometryProgress)}% · Restoring cached planet terrain`
          : `${Math.round(geometryProgress)}% · Generating planet terrain`
      : displayedPhase === 'physics'
        ? sceneComplete && playerSpawnStatus === 'resolving'
          ? 'Positioning player on terrain'
          : `${Math.round(sceneProgress)}% · Building physics scene`
      : displayedPhase === 'shaders'
        ? gpuPreparationTotal > 0
          ? `${gpuPreparationCompleted} / ${gpuPreparationTotal} · ${gpuPreparationLabel || 'Preparing GPU programs'}`
          : 'Preparing GPU programs'
        : 'Ready to enter';

  return (
    <div className={`loading-screen${fading ? ' loading-screen--fade' : ''}`}>
      <div className="loading-screen__center">
        <div className="loading-screen__brand">
          <span className="loading-screen__dot" />
          <h2 className="loading-screen__title">PLANET</h2>
          <span className="loading-screen__dot" />
        </div>
        <p className="loading-screen__subtitle">Loading universe…</p>

        <div
          className="loading-screen__bar"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="전체 로딩 진행률"
        >
          <div className="loading-screen__bar-fill" style={{ width: `${displayedProgress}%` }} />
        </div>

        <div className="loading-screen__meta">
          <span className="loading-screen__pct">{pct}%</span>
          <span className="loading-screen__count">{PHASE_LABEL[displayedPhase]}</span>
        </div>

        <p className="loading-screen__item" title={phaseDetail}>
          {phaseDetail}
        </p>

        <p className="loading-screen__hint">Stabilizing orbit</p>
      </div>
    </div>
  );
}
