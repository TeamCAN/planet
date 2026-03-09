import Game from "@/scenes/Game";
import PlanetTestScene from "@/scenes/test/PlanetTestScene";
import SnowTestScene from "@/scenes/test/SnowTestScene";
import UiTestScene from "@/scenes/test/UiTestScene";
import PeerTestScene from "@/scenes/test/PeerTestScene";
import AuthTestScene from "@/scenes/test/AuthTestScene";
import IntegratedTestScene from "@/scenes/test/IntegratedTestScene";
import NameTagTestScene from "@/scenes/test/NameTagTestScene";

export const SCENES = {
  GAME: Game,
  PLANET: PlanetTestScene,
  SNOW: SnowTestScene,
  UI_TEST: UiTestScene,
  PEER_TEST: PeerTestScene,
  AUTH_TEST: AuthTestScene,
  INTEGRATED: IntegratedTestScene,
  NAMETAG_TEST: NameTagTestScene,
} as const;

export function SceneManager({ current }: { current: keyof typeof SCENES }) {
  const SceneComponent = SCENES[current];
  return <SceneComponent />;
}