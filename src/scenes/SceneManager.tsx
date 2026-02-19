import Game from "@/scenes/Game";
import PlanetTestScene from "@/scenes/PlanetTestScene";
import PeerTestScene from "@/scenes/PeerTestScene";
import AuthTestScene from "@/scenes/authTestScene";
import IntegratedTestScene from "@/scenes/integratedTestScene";
import NameTagTestScene from "@/scenes/NameTagTestScene";

export const SCENES = {
  GAME: Game,
  PLANET: PlanetTestScene,
  PEER_TEST: PeerTestScene,
  AUTH_TEST: AuthTestScene,
  INTEGRATED: IntegratedTestScene,
  NAMETAG_TEST: NameTagTestScene,
} as const;

export function SceneManager({ current }: { current: keyof typeof SCENES }) {
  const SceneComponent = SCENES[current];
  return <SceneComponent />;
}