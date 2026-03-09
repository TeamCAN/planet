import type { KeyboardControlsEntry } from "@react-three/drei";
import { useKeyboardControls } from "@react-three/drei";
import * as THREE from "three";

export type KeyboardControlType = "left" | "right" | "forward" | "backward" | "up" | "down" | "shift";

export { useKeyboardControls };

export const keyboardControlMap: KeyboardControlsEntry<KeyboardControlType>[] = [
    {name: "left", keys: ["KeyA"]},
    {name: "right", keys: ["KeyD"]},
    {name: "forward", keys: ["KeyW"]},
    {name: "backward", keys: ["KeyS"]},
    {name: "up", keys: ["Space"]},
    {name: "down", keys: ["KeyC"]},
    {name: "shift", keys: ["ShiftLeft", "ShiftRight"]},
]

export const renderSettings = {
  antialiasing: true,
  powerPreference : "high-performance" as WebGLPowerPreference,
  shadowMapType: THREE.VSMShadowMap as Partial<THREE.WebGLShadowMap>,

  shadowMapSize: [2048, 2048],
  shadowRadius: 4,
  shadowBlurSamples: 25,
  shadowCastingRange: 40,
  shadowCameraFar: 1000,
}

export const planetSettings = {
  radius: 500
}