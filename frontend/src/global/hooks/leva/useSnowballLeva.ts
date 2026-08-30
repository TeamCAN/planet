import { useControls, folder } from "leva";
import { useEffect } from "react";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { snowballSettings } from "@/features/snowball/constants";
import { useWorld } from "koota/react";
import { SnowballRef } from "@/core/traits/SnowballRef";
import { useSceneStore } from "@/scenes/stores/useSceneStore";

// Leva debug panel showing/controlling live snowball stats (only visible in the SNOW scene)
export const useSnowballLeva = () => {
    const world = useWorld();

    const [, set] = useControls(() => ({
        Snowball: folder({
            rad: {
                value: snowballSettings.initialRadius,
                min: snowballSettings.initialRadius,
                max: snowballSettings.maxRadius,
                label: "Radius",
                editable: false,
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
            render: (get) => get("Runtime.scene") === "SNOW",
            collapsed: true,
        })
    }));

    // Poll snowball entities periodically and push changed values into the Leva panel
    useEffect(() => {
        let last = { r: 0, v: 0, c: false, d: 0, e: 0 };

        const id = setInterval(() => {
            if (useSceneStore.getState().currentScene !== 'SNOW') return;

            world.query(SnowballRef).updateEach(([snowball]) => {
                const v = Number(snowball.currentVelocity.toFixed(2));
                const d = Number(snowball.lastDamage.toFixed(4));
                const e = Number(snowball.kineticEnergy.toFixed(2));
                const r = Number(snowball.radius.toFixed(3));
                const c = snowball.isColliding;

                // Only push an update to Leva when a tracked value actually changed
                if (v !== last.v || d !== last.d || e !== last.e || r !== last.r || c !== last.c) {
                    last = { v, d, e, r, c };
                    set({ rad: r, currentVelocity: v, isColliding: c, lastDamage: d, kineticEnergy: e });
                }
            });
        }, 100);

        return () => clearInterval(id);
    }, [world, set]);
};
