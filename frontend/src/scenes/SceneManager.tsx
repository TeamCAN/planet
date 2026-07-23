import EntryScreen from "@/scenes/EntryScreen";
import PlanetSelectScreen from "@/scenes/PlanetSelectScreen";
import Game from "@/scenes/Game";
import PlanetTestScene from "@/scenes/test/PlanetTestScene";
import SnowTestScene from "@/scenes/test/SnowTestScene";
import UiTestScene from "@/scenes/test/UiTestScene";
import PeerTestScene from "@/scenes/test/PeerTestScene";
import AuthTestScene from "@/scenes/test/authTestScene";
import IntegratedTestScene from "@/scenes/test/integratedTestScene";
import NameTagTestScene from "@/scenes/test/NameTagTestScene";
import SnowPeerSyncTestScene from "@/scenes/test/SnowPeerSyncTestScene";
import type { SceneType } from "./types";
import SoundTestScene from "@/scenes/test/SoundTestScene";

export const SCENES = {
  ENTRY: EntryScreen,
  PLANET_SELECT: PlanetSelectScreen,
  SESSION_SELECT: Game,
  GAME: Game,
  PLANET: PlanetTestScene,
  SNOW: SnowTestScene,
  UI_TEST: UiTestScene,
  PEER_TEST: PeerTestScene,
  AUTH_TEST: AuthTestScene,
  INTEGRATED: IntegratedTestScene,
  NAMETAG_TEST: NameTagTestScene,
  SNOW_PEER_SYNC: SnowPeerSyncTestScene,
  SOUND: SoundTestScene,
} as const;

export type SceneKey = keyof typeof SCENES;

export function SceneManager({ current }: { current: string }) {
  // Fall back to the main GAME scene if the requested scene key is unknown.
  const SceneComponent = SCENES[current as SceneType] ?? SCENES.GAME;

  return <SceneComponent />;
}
