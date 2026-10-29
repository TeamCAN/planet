const GAMEPLAY_PLANETS = new Set(['PLANET', 'EMBER_PLANET', 'SNOW', 'GAME']);

export const isGameplayPlanet = (scene: string) => GAMEPLAY_PLANETS.has(scene);

export const sessionPlanet = (scene: string, lastGameScene: string) =>
  isGameplayPlanet(scene) ? scene : isGameplayPlanet(lastGameScene) ? lastGameScene : 'PLANET';

export const keepsSession = (previous: string, next: string, roomPlanet = '') =>
  previous === next || (isGameplayPlanet(previous) && next === 'SESSION_SELECT')
    || ((previous === 'PLANET_SELECT' || previous === 'SESSION_SELECT')
      && isGameplayPlanet(next) && roomPlanet === next);

export const acceptsSessionEntry = (
  joined: { sessionId: string; requestId?: string; session?: { planet: string } },
  planet: string | null, requestId: string | null, roomId: string,
) => Boolean(planet && joined.session?.planet === planet
  && (requestId ? joined.requestId === requestId : joined.sessionId === roomId));
