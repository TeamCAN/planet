import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { useEntryUiStore } from '@/scenes/stores/useEntryUiStore';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';

export function startLoadingPerformanceTracking() {
  let disposed = false;
  let previous = performance.now();
  let startedAt = previous;
  let frames: number[] = [];
  const phase = () => {
    const entry = useEntryUiStore.getState();
    const loading = useLoadingStore.getState();
    return `${useSceneStore.getState().currentScene}:${entry.previewReady ? 'visible' : 'preview'}:${entry.resourcesReady ? 'ready' : 'pending'}:${loading.shaderStatus}:${loading.gpuPreparationLabel}`;
  };
  let currentPhase = phase();
  const report = () => {
    if (!frames.length) return;
    const sorted = [...frames].sort((a, b) => a - b);
    console.info('[Loading frames] ' + JSON.stringify({ phase: currentPhase, durationMs: Math.round(performance.now() - startedAt), frames: frames.length, fps: Math.round(1000 * frames.length / frames.reduce((a, b) => a + b, 0)), p95Ms: Math.round(sorted[Math.floor((sorted.length - 1) * .95)]), worstMs: Math.round(sorted.at(-1)!), over50: frames.filter((ms) => ms > 50).length }));
    frames = [];
    startedAt = performance.now();
  };
  const frame = (now: number) => {
    if (disposed) return;
    if (!document.hidden) frames.push(now - previous);
    previous = now;
    const next = phase();
    if (next !== currentPhase || now - startedAt > 2000) { report(); currentPhase = next; }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.duration >= 100) console.info('[Loading long task] ' + JSON.stringify({ phase: phase(), durationMs: Math.round(entry.duration), startMs: Math.round(entry.startTime) }));
    }
  });
  observer.observe({ type: 'longtask', buffered: true });
  import.meta.hot?.dispose(() => { disposed = true; observer.disconnect(); });
}
