import { lazy } from 'react';
import Game from "@/scenes/Game";
import PlanetTestScene from "@/scenes/test/PlanetTestScene";
import SnowTestScene from "@/scenes/test/SnowTestScene";
import UiTestScene from "@/scenes/test/UiTestScene";
import AuthTestScene from "@/scenes/test/authTestScene";
import IntegratedTestScene from "@/scenes/test/integratedTestScene";
import NameTagTestScene from "@/scenes/test/NameTagTestScene";
import type { SceneType } from "./types";
import SoundTestScene from "@/scenes/test/SoundTestScene";
import EmberPlanetScene from "@/scenes/EmberPlanetScene";

const EntryScreen = lazy(() => import('@/scenes/EntryScreen'));
const PlanetSelectScreen = lazy(() => import('@/scenes/PlanetSelectScreen'));

export const SCENES = {
  ENTRY: EntryScreen,
  PLANET_SELECT: PlanetSelectScreen,
  SESSION_SELECT: Game,
  GAME: Game,
  PLANET: PlanetTestScene,
  EMBER_PLANET: EmberPlanetScene,
  SNOW: SnowTestScene,
  UI_TEST: UiTestScene,
  AUTH_TEST: AuthTestScene,
  INTEGRATED: IntegratedTestScene,
  NAMETAG_TEST: NameTagTestScene,
  SOUND: SoundTestScene,
} as const;

export type SceneKey = keyof typeof SCENES;

export function SceneManager({ current }: { current: string }) {
  // Fall back to the main GAME scene if the requested scene key is unknown.
  const SceneComponent = SCENES[current as SceneType] ?? SCENES.GAME;

  return <SceneComponent />;
}
