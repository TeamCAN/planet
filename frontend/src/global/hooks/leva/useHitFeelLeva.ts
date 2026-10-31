import { useControls } from "leva";
import { getDefaultHitFeelSettings, updateHitFeelSettings } from "@/features/weapon/hitFeelSettings";

const rifle = getDefaultHitFeelSettings("RIFLE");
const pistol = getDefaultHitFeelSettings("PISTOL");

export function useHitFeelLeva() {
  useControls("Hit Feel", () => ({
    rifleKnockback: {
      label: "Rifle Knockback x", value: rifle.knockbackMultiplier,
      min: 0, max: 100, step: 0.1,
      onChange: (value) => updateHitFeelSettings("RIFLE", { knockbackMultiplier: value }),
    },
    pistolKnockback: {
      label: "Pistol Knockback x", value: pistol.knockbackMultiplier,
      min: 0, max: 100, step: 0.1,
      onChange: (value) => updateHitFeelSettings("PISTOL", { knockbackMultiplier: value }),
    },
    rifleHitStopMs: {
      label: "Rifle Hit Stop",
      value: rifle.hitStopMs,
      min: 0,
      max: 160,
      step: 1,
      onChange: (value) => updateHitFeelSettings("RIFLE", { hitStopMs: value }),
    },
    rifleReactMs: {
      label: "Rifle React",
      value: rifle.reactMs,
      min: 0,
      max: 320,
      step: 1,
      onChange: (value) => updateHitFeelSettings("RIFLE", { reactMs: value }),
    },
    rifleShake: {
      label: "Rifle Shake",
      value: rifle.shakeIntensity,
      min: 0,
      max: 0.08,
      step: 0.001,
      onChange: (value) => updateHitFeelSettings("RIFLE", { shakeIntensity: value }),
    },
    rifleFovPunch: {
      label: "Rifle FOV",
      value: rifle.fovPunch,
      min: 0,
      max: 6,
      step: 0.1,
      onChange: (value) => updateHitFeelSettings("RIFLE", { fovPunch: value }),
    },
    pistolHitStopMs: {
      label: "Pistol Hit Stop",
      value: pistol.hitStopMs,
      min: 0,
      max: 180,
      step: 1,
      onChange: (value) => updateHitFeelSettings("PISTOL", { hitStopMs: value }),
    },
    pistolReactMs: {
      label: "Pistol React",
      value: pistol.reactMs,
      min: 0,
      max: 360,
      step: 1,
      onChange: (value) => updateHitFeelSettings("PISTOL", { reactMs: value }),
    },
    pistolShake: {
      label: "Pistol Shake",
      value: pistol.shakeIntensity,
      min: 0,
      max: 0.1,
      step: 0.001,
      onChange: (value) => updateHitFeelSettings("PISTOL", { shakeIntensity: value }),
    },
    pistolFovPunch: {
      label: "Pistol FOV",
      value: pistol.fovPunch,
      min: 0,
      max: 8,
      step: 0.1,
      onChange: (value) => updateHitFeelSettings("PISTOL", { fovPunch: value }),
    },
    impactMs: {
      label: "Impact Life",
      value: rifle.impactMs,
      min: 80,
      max: 600,
      step: 5,
      onChange: (value) => {
        updateHitFeelSettings("RIFLE", { impactMs: value });
        updateHitFeelSettings("PISTOL", { impactMs: value });
      },
    },
    decalMs: {
      label: "Decal Life",
      value: rifle.decalMs,
      min: 200,
      max: 5000,
      step: 50,
      onChange: (value) => {
        updateHitFeelSettings("RIFLE", { decalMs: value });
        updateHitFeelSettings("PISTOL", { decalMs: value });
      },
    },
    shakeMs: {
      label: "Shake Life",
      value: rifle.shakeMs,
      min: 20,
      max: 300,
      step: 5,
      onChange: (value) => {
        updateHitFeelSettings("RIFLE", { shakeMs: value });
        updateHitFeelSettings("PISTOL", { shakeMs: value });
      },
    },
    fovRecovery: {
      label: "FOV Recovery",
      value: rifle.fovRecovery,
      min: 4,
      max: 40,
      step: 0.5,
      onChange: (value) => {
        updateHitFeelSettings("RIFLE", { fovRecovery: value });
        updateHitFeelSettings("PISTOL", { fovRecovery: value });
      },
    },
  }), { collapsed: true });
}
