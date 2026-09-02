let sharedSpin = -0.4;
let motionTarget: 0 | 1 | 2 | 3 = 0;
let motionVersion = 0;
let entryIntroPlayed = false;

export function getEntryPlanetSpin() {
  return sharedSpin;
}

export function setEntryPlanetSpin(spin: number) {
  sharedSpin = spin;
}

export function setEntryPlanetMotionTarget(target: "entry" | "select" | "launch") {
  motionTarget = target === "launch" ? 2 : target === "select" ? 1 : 0;
  motionVersion += 1;
}

export function requestEntryPlanetIntro() {
  if (entryIntroPlayed) return false;
  entryIntroPlayed = true;
  motionTarget = 3;
  motionVersion += 1;
  return true;
}

export function getEntryPlanetMotion() {
  return { target: motionTarget, version: motionVersion } as const;
}
