import Game from "@/scenes/Game";
import PlanetTestScene from "@/scenes/PlanetTestScene";
import UiTestScene from "@/scenes/uiTestScene";

export const SCENES = {
  GAME: Game,
  PLANET: PlanetTestScene,
  UI_TEST: UiTestScene,
} as const;

export function SceneManager({ current }: { current: keyof typeof SCENES }) {
  const SceneComponent = SCENES[current];
  return <SceneComponent />;
}