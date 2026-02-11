import Game from "@/scenes/Game";
import PlanetTestScene from "@/scenes/PlanetTestScene";
import SnowTestScene from "@/scenes/SnowTestScene";

export const SCENES = {
  GAME: Game,
  PLANET: PlanetTestScene,
  SNOW: SnowTestScene,
} as const;

export function SceneManager({ current }: { current: keyof typeof SCENES }) {
  const SceneComponent = SCENES[current];
  return <SceneComponent />;
}