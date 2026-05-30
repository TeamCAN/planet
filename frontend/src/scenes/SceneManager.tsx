import { useEffect } from "react";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import EntryScreen from "@/scenes/EntryScreen";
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

export const SCENES = {
  ENTRY: EntryScreen,
  GAME: Game,
  PLANET: PlanetTestScene,
  SNOW: SnowTestScene,
  UI_TEST: UiTestScene,
  PEER_TEST: PeerTestScene,
  AUTH_TEST: AuthTestScene,
  INTEGRATED: IntegratedTestScene,
  NAMETAG_TEST: NameTagTestScene,
  SNOW_PEER_SYNC: SnowPeerSyncTestScene,
} as const;

export function SceneManager({ current }: { current: string }) {
  const SceneComponent = SCENES[current as SceneType] ?? SCENES.GAME;

  return <SceneComponent />;
}
