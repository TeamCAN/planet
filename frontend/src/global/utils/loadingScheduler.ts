export type CancelScheduledLoadingTask = () => void;

export function scheduleLoadingTask(callback: () => void): CancelScheduledLoadingTask {
  let completed = false;
  let animationFrame = 0;
  let fallbackTimer = 0;
  let channel: MessageChannel | null = null;

  const cleanup = () => {
    if (animationFrame) cancelAnimationFrame(animationFrame);
    if (fallbackTimer) window.clearTimeout(fallbackTimer);
    channel?.port1.close();
    channel?.port2.close();
    document.removeEventListener('visibilitychange', handleVisibilityChange);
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
    fallbackTimer = window.setTimeout(run, 1000);
  };

  const scheduleVisible = () => {
    animationFrame = requestAnimationFrame(run);
  };

  function handleVisibilityChange() {
    if (completed || !document.hidden || !animationFrame) return;
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    scheduleHidden();
  }

  document.addEventListener('visibilitychange', handleVisibilityChange);
  if (document.hidden) scheduleHidden();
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
    retryTimer = window.setTimeout(() => {
      retryTimer = 0;
      cancelScheduledTask = scheduleLoadingTask(run);
    }, retryDelayMs);
  };

  cancelScheduledTask = scheduleLoadingTask(run);
  return () => {
    if (cancelled) return;
    cancelled = true;
    cancelScheduledTask();
    window.clearTimeout(retryTimer);
  };
}
