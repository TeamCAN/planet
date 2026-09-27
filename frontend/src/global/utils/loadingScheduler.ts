export type CancelScheduledLoadingTask = () => void;

const activeTransitionPauses = new Set<symbol>();
const activeLoadingPaces = new Set<symbol>();
const waitingTasks = new Set<() => void>();

export function paceLoadingTasks(): () => void {
  const pace = Symbol('interactive loading');
  activeLoadingPaces.add(pace);
  return () => { activeLoadingPaces.delete(pace); };
}

export function areLoadingTasksPaced(): boolean {
  return activeLoadingPaces.size > 0;
}

export function pauseLoadingTasks(): () => void {
  const pause = Symbol('loading transition');
  activeTransitionPauses.add(pause);
  return () => {
    if (!activeTransitionPauses.delete(pause) || activeTransitionPauses.size) return;
    const tasks = [...waitingTasks];
    waitingTasks.clear();
    tasks.forEach((schedule) => schedule());
  };
}

export function scheduleLoadingTask(callback: () => void): CancelScheduledLoadingTask {
  let completed = false;
  let animationFrame = 0;
  let fallbackTimer = 0;
  let channel: MessageChannel | null = null;

  const cancelFrame = typeof cancelAnimationFrame === 'function'
    ? cancelAnimationFrame
    : (id: number) => clearTimeout(id);
  const requestFrame = typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame
    : (frameCallback: FrameRequestCallback) => setTimeout(
      () => frameCallback(performance.now()),
      0,
    ) as unknown as number;
  const pageDocument = typeof document === 'undefined' ? null : document;

  const cleanup = () => {
    if (animationFrame) cancelFrame(animationFrame);
    if (fallbackTimer) clearTimeout(fallbackTimer);
    channel?.port1.close();
    channel?.port2.close();
    pageDocument?.removeEventListener('visibilitychange', handleVisibilityChange);
    animationFrame = 0;
    fallbackTimer = 0;
    channel = null;
  };

  const run = () => {
    if (completed) return;
    if (activeTransitionPauses.size) {
      cleanup();
      waitingTasks.add(schedule);
      return;
    }
    completed = true;
    cleanup();
    callback();
  };

  const scheduleHidden = () => {
    channel = new MessageChannel();
    channel.port1.onmessage = run;
    channel.port2.postMessage(undefined);
    fallbackTimer = setTimeout(run, 1000) as unknown as number;
  };

  const scheduleVisible = () => {
    animationFrame = requestFrame(run);
  };

  function handleVisibilityChange() {
    if (completed || !pageDocument?.hidden || !animationFrame) return;
    cancelFrame(animationFrame);
    animationFrame = 0;
    scheduleHidden();
  }

  const schedule = () => {
    if (completed) return;
    if (activeTransitionPauses.size) {
      waitingTasks.add(schedule);
      return;
    }
    waitingTasks.delete(schedule);
    pageDocument?.addEventListener('visibilitychange', handleVisibilityChange);
    if (pageDocument?.hidden) scheduleHidden();
    else scheduleVisible();
  };

  schedule();

  return () => {
    if (completed) return;
    completed = true;
    waitingTasks.delete(schedule);
    cleanup();
  };
}

export function yieldToLoadingTask(): Promise<void> {
  return new Promise((resolve) => {
    if (areLoadingTasksPaced() && typeof document !== 'undefined' && !document.hidden) {
      if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(() => { setTimeout(() => { scheduleLoadingTask(resolve); }, 32); }, { timeout: 80 });
      } else {
        setTimeout(() => { scheduleLoadingTask(resolve); }, 32);
      }
      return;
    }
    scheduleLoadingTask(resolve);
  });
}

export function scheduleLoadingRetry(
  callback: () => boolean,
  retryDelayMs = 50,
): CancelScheduledLoadingTask {
  let cancelled = false;
  let retryTimer = 0;
  let cancelScheduledTask: CancelScheduledLoadingTask = () => undefined;

  const run = () => {
    if (cancelled || callback()) return;
    retryTimer = setTimeout(() => {
      retryTimer = 0;
      cancelScheduledTask = scheduleLoadingTask(run);
    }, retryDelayMs) as unknown as number;
  };

  cancelScheduledTask = scheduleLoadingTask(run);
  return () => {
    if (cancelled) return;
    cancelled = true;
    cancelScheduledTask();
    clearTimeout(retryTimer);
  };
}
