import { getCpuProfilerSession, recordCpuMarker, recordCpuTask } from './cpuFrameProfiler';

interface AnimationFrameEntry extends PerformanceEntry {
  blockingDuration?: number;
  scripts?: { forcedStyleAndLayoutDuration?: number }[];
}

// 브라우저 관측 이벤트는 R3F 프레임 합계와 분리해 겹치는 작업의 이중 합산 방지
export function observeBrowserCpu(): () => void {
  if (typeof PerformanceObserver === 'undefined') return () => undefined;
  const session = getCpuProfilerSession();
  const observers: PerformanceObserver[] = [];
  for (const type of ['longtask', 'long-animation-frame']) {
    if (!PerformanceObserver.supportedEntryTypes.includes(type)) continue;
    const observer = new PerformanceObserver(list => {
      if (getCpuProfilerSession() !== session) return;
      for (const entry of list.getEntries()) {
        if (type === 'longtask') recordCpuTask('Browser long task', entry.startTime, entry.duration);
        else {
          const frame = entry as AnimationFrameEntry;
          recordCpuMarker('Browser long animation frame', { startedAt: entry.startTime, durationMs: entry.duration,
            blockingMs: frame.blockingDuration ?? 0,
            forcedStyleAndLayoutMs: frame.scripts?.reduce((total, script) => total + (script.forcedStyleAndLayoutDuration ?? 0), 0) ?? 0 });
        }
      }
    });
    observer.observe({ type, buffered: false }); observers.push(observer);
  }
  return () => observers.forEach(observer => observer.disconnect());
}
