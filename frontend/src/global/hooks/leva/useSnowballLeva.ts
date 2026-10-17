import { useControls, folder } from "leva";
import { useEffect } from "react";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { snowballSettings } from "@/features/snowball/constants";
import { useWorld } from "koota/react";
import { SnowballRef } from "@/core/traits/SnowballRef";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import { INITIAL_SNOWBALL_SCORE } from "@/features/snowball/score";

// 눈 행성과 눈 테스트 장면의 눈덩이 디버그 패널
export const useSnowballLeva = () => {
    const world = useWorld();

    const [, set] = useControls(() => ({
        Snowball: folder({
            rad: {
                value: snowballSettings.initialRadius,
                min: snowballSettings.initialRadius,
                max: 100,
                label: "Radius",
                editable: false,
            },
            testScore: {
                value: INITIAL_SNOWBALL_SCORE,
                min: INITIAL_SNOWBALL_SCORE,
                max: 3000,
                step: 10,
                label: "Set Score (Size)",
                onChange: (score: number) => useSnowballStore.getState().setScore(score),
            },
            movementSpeed: {
                value: useSnowballStore.getState().movementSpeed,
                min: 0,
                max: 50,
                step: 0.5,
                label: "Max Speed",
                onChange: (v) => useSnowballStore.getState().setMovementSpeed(v),
            },
            currentVelocity: { value: 0, label: "Velocity", editable: false },
            isColliding: { value: false, label: "Collision", editable: false },
            lastDamage: { value: 0, label: "Last Dmg", editable: false },
            kineticEnergy: { value: 0, label: "Energy", editable: false },
        }, {
            render: (get) => get("Runtime.scene") === "SNOW" || get("Runtime.scene") === "PLANET",
            collapsed: true,
        })
    }));

    // 눈덩이 상태를 주기적으로 Leva 패널에 반영
    useEffect(() => {
        let last = { r: 0, v: 0, c: false, d: 0, e: 0 };

        const id = setInterval(() => {
            const scene = useSceneStore.getState().currentScene;
            if (scene !== 'SNOW' && scene !== 'PLANET') return;

            world.query(SnowballRef).updateEach(([snowball]) => {
                const v = Number(snowball.currentVelocity.toFixed(2));
                const d = Number(snowball.lastDamage.toFixed(4));
                const e = Number(snowball.kineticEnergy.toFixed(2));
                const r = Number(snowball.radius.toFixed(3));
                const c = snowball.isColliding;

                // 추적 값이 바뀐 경우에만 Leva 갱신
                if (v !== last.v || d !== last.d || e !== last.e || r !== last.r || c !== last.c) {
                    last = { v, d, e, r, c };
                    set({ rad: r, currentVelocity: v, isColliding: c, lastDamage: d, kineticEnergy: e });
                }
            });
        }, 100);

        return () => clearInterval(id);
    }, [world, set]);
};
