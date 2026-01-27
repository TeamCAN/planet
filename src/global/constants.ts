import type { KeyboardControlsEntry } from "@react-three/drei";
import * as THREE from "three";

export type KeyboardControlType = "left" | "right" | "forward" | "backward";

export const keyboardControlMap: KeyboardControlsEntry<KeyboardControlType>[] = [
    {name: "left", keys: ["KeyA"]},
    {name: "right", keys: ["KeyD"]},
    {name: "forward", keys: ["KeyW"]},
    {name: "backward", keys: ["KeyS"]},
]

export const renderSettings = {
  antialiasing: true,
  powerPreference : "high-performance" as WebGLPowerPreference,
  shadowMapSize: [2048, 2048],
  shadowRadius: 4,
  shadowBlurSamples: 25,
  shadowCastingRange: 100,
  shadowCameraFar: 1000,
  shadowMapType: THREE.PCFSoftShadowMap as Partial<THREE.WebGLShadowMap>,
}

export const planetSettings = {
  radius: 500
}