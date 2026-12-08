let sharedSpin = -0.4;
let motionTarget: 0 | 1 | 2 | 3 | 4 = 0;
let motionVersion = 0;
let motionStartedAt = 0;
let completedMotionVersion = -1;
let entryIntroPlayed = false;

export function getEntryPlanetSpin() {
  return sharedSpin;
}

export function setEntryPlanetSpin(spin: number) {
  sharedSpin = spin;
}

export function setEntryPlanetMotionTarget(target: "entry" | "select" | "launch" | "return") {
  motionTarget = target === "return" ? 4 : target === "launch" ? 2 : target === "select" ? 1 : 0;
  motionVersion += 1;
  motionStartedAt = performance.now();
  return motionVersion;
}

/** Restore the lobby pose even when navigation bypasses its animated buttons. */
export function syncEntryPlanetMotionForScene(scene: string) {
  const target = scene === 'ENTRY' ? 'entry'
    : scene === 'PLANET_SELECT' || scene === 'SESSION_SELECT' ? 'select'
    : null;
  if (target === null) return;
  const expected = target === 'entry' ? 0 : 1;
  if (motionTarget !== expected) setEntryPlanetMotionTarget(target);
}

export function completeEntryPlanetMotion(version: number) {
  if (version === motionVersion) completedMotionVersion = version;
}

/** Resolve after the renderer has committed the last animation frame. */
export async function waitForEntryPlanetMotion(version: number, signal?: AbortSignal) {
  do {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    if (signal?.aborted) throw new Error('Planet transition cancelled');
    if (version !== motionVersion) throw new Error('Planet transition was superseded');
  } while (completedMotionVersion !== version);
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  if (signal?.aborted) throw new Error('Planet transition cancelled');
  if (version !== motionVersion) throw new Error('Planet transition was superseded');
}

export function requestEntryPlanetIntro() {
  if (entryIntroPlayed) return false;
  entryIntroPlayed = true;
  motionTarget = 3;
  motionVersion += 1;
  motionStartedAt = performance.now();
  return true;
}

export function getEntryPlanetMotion() {
  return { target: motionTarget, version: motionVersion, startedAt: motionStartedAt } as const;
}
