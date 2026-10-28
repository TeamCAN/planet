const GAMEPLAY_PLANETS = new Set(['PLANET', 'EMBER_PLANET', 'SNOW', 'GAME']);

export const isGameplayPlanet = (scene: string) => GAMEPLAY_PLANETS.has(scene);

export const sessionPlanet = (scene: string, lastGameScene: string) =>
  isGameplayPlanet(scene) ? scene : isGameplayPlanet(lastGameScene) ? lastGameScene : 'PLANET';

export const keepsSession = (previous: string, next: string) =>
  previous === next || (previous === 'SESSION_SELECT' && isGameplayPlanet(next))
    || (isGameplayPlanet(previous) && next === 'SESSION_SELECT');
