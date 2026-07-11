import { useRef } from "react";
import { button, folder, useControls } from "leva";
import { DEATH_CAUSES, usePlayerDeathStore } from "@/features/player/death";
import type { DeathCause } from "@/features/player/death";

const PLAYER_DEATH_DEBUG_SCENES = new Set([
  "GAME",
  "PLANET",
  "SNOW",
  "SNOW_PEER_SYNC",
  "INTEGRATED",
]);

export const usePlayerDeathLeva = () => {
  const selectedCauseRef = useRef<DeathCause>("fall");

  useControls(() => ({
    "Player Death": folder({
      cause: {
        value: selectedCauseRef.current,
        options: DEATH_CAUSES,
        onChange: (value: DeathCause) => {
          selectedCauseRef.current = value;
        },
      },
      trigger: button(() => {
        usePlayerDeathStore.getState().triggerDeath(selectedCauseRef.current);
      }),
    }, {
      render: (get) => PLAYER_DEATH_DEBUG_SCENES.has(get("scene")),
      collapsed: true,
    }),
  }));
};
