import { useRef } from "react";
import { button, folder, useControls } from "leva";
import { useSnowballDummyStore } from "@/features/snowball/debug/useSnowballDummyStore";
import { MIN_SNOWBALL_SCORE } from "@/features/snowball/score";

// 서버 없이 눈덩이 피격·사망·킬 로그를 로컬에서 확인하기 위한 더미 소환/제거
export const useSnowballDummyLeva = () => {
  const scoreRef = useRef(useSnowballDummyStore.getState().spawnScore);

  useControls(() => ({
    "Snowball Dummy": folder({
      score: {
        value: scoreRef.current,
        min: MIN_SNOWBALL_SCORE + 1,
        max: 5000,
        step: 10,
        onChange: (value: number) => {
          scoreRef.current = value;
        },
      },
      spawn: button(() => useSnowballDummyStore.getState().spawn(scoreRef.current)),
      remove: button(() => useSnowballDummyStore.getState().remove()),
    }, {
      render: (get) => get("Runtime.scene") === "PLANET",
      collapsed: true,
    }),
  }));
};
