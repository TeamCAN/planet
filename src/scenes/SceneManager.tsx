import Game from "@/scenes/Game";
import PlanetTestScene from "@/scenes/PlanetTestScene";
import PeerTestScene from "@/scenes/PeerTestScene";

export const SCENES = {
  GAME: Game,
  PLANET: PlanetTestScene,
  PEER_TEST: PeerTestScene,
} as const;

export function SceneManager({ current }: { current: keyof typeof SCENES }) {
  const SceneComponent = SCENES[current];
  return <SceneComponent />;
}