import Game from "@/scenes/Game";
import PlanetTestScene from "@/scenes/PlanetTestScene";

export const SCENES = {
  GAME: Game,
  PLANET: PlanetTestScene,
} as const;

export function SceneManager({ current }: { current: keyof typeof SCENES }) {
  const SceneComponent = SCENES[current];
  return <SceneComponent />;
}