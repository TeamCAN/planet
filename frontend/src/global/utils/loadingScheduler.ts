export type CancelScheduledLoadingTask = () => void;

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

  pageDocument?.addEventListener('visibilitychange', handleVisibilityChange);
  if (pageDocument?.hidden) scheduleHidden();
  else scheduleVisible();

  return () => {
    if (completed) return;
    completed = true;
    cleanup();
  };
}

export function yieldToLoadingTask(): Promise<void> {
  return new Promise((resolve) => {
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
