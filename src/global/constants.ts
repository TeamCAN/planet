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

// Rapier Collision Groups (Membership << 16 | Filter)
// Note: bits 0-15 are Filter, bits 16-31 are Membership
export const COLLISION_GROUPS = {
  GROUND:            (0x0001 << 16) | 0xffff,  // Group 0, interacts with everything
  PLAYER:            (0x0002 << 16) | 0xffff,  // Group 1, interacts with everything
  SNOWBALL:          (0x0004 << 16) | 0xffff,  // Group 2, interacts with everything
  OBSTACLE:          (0x0008 << 16) | 0xffff,  // Group 3, interacts with everything
  WATER:             (0x0010 << 16) | 0xfff6,  // Group 4, excludes GROUND(0x0001) and OBSTACLE(0x0008) detection
  SENSOR:            (0x0020 << 16) | 0xffff,  // Group 5, interacts with everything
  CAMERA_RAY_FILTER: (0x8000 << 16) | 0x0001,  // Ray-only: detects GROUND group only
} as const;

export const planetSettings = {
  radius: 500
}

export const NETWORK_SYNC_INTERVAL = 50; // 20Hz (ms)