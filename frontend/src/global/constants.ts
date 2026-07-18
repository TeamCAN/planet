import type { KeyboardControlsEntry } from "@react-three/drei";
import { useKeyboardControls } from "@react-three/drei";
import * as THREE from "three";

/**
 * Rapier 충돌 그룹 비트마스크 생성 헬퍼
 *
 * @param membership - 이 객체가 속하는 그룹 인덱스 배열 (0-15)
 * @param filter     - 충돌을 감지할 그룹 인덱스 배열 (0-15)
 * @returns Rapier collisionGroups prop에 전달할 32bit 정수
 */
export function physicsGroups(membership: number[], filter: number[]): number {
    const m = membership.reduce((acc, g) => acc | (1 << g), 0);
    const f = filter.reduce((acc, g) => acc | (1 << g), 0);
    return (m << 16) | f;
}

// ─── 그룹 인덱스 ────────────────────────────────────────────────────────────
export const G = {
    WORLD:           0, // 지형, 행성, 고정 오브젝트
    PLAYER:          1, // 로컬 플레이어
    REMOTE_PLAYER:   2, // 원격 플레이어
    SNOWBALL:        3, // 내 눈덩이
    REMOTE_SNOWBALL: 4, // 상대방 눈덩이
    WATER: 5, // 물
    CAMERA: 6,
    CAMERA_SENSOR: 7, // 충돌 감지용 센서
} as const;

// ─── 충돌 규칙 ───────────────────────────────────────────────────────────────
// PLAYER        : 지형·원격플레이어·상대눈덩이와 충돌 (내 눈덩이 제외)
// REMOTE_PLAYER : 지형·로컬플레이어·내눈덩이와 충돌  (상대눈덩이 제외)
// SNOWBALL      : 지형·원격플레이어와 충돌           (로컬플레이어 제외)
// REMOTE_SNOWBALL: 지형·로컬플레이어와 충돌          (원격플레이어 제외)
// export const COLLISION_GROUPS = {
//     WORLD:           physicsGroups([G.WORLD],           [G.WORLD, G.PLAYER, G.REMOTE_PLAYER, G.SNOWBALL, G.REMOTE_SNOWBALL]),
//     PLAYER:          physicsGroups([G.PLAYER],          [G.WORLD, G.REMOTE_PLAYER, G.REMOTE_SNOWBALL]),
//     REMOTE_PLAYER:   physicsGroups([G.REMOTE_PLAYER],   [G.WORLD, G.PLAYER, G.SNOWBALL]),
//     SNOWBALL:        physicsGroups([G.SNOWBALL],         [G.WORLD, G.REMOTE_PLAYER]),
//     REMOTE_SNOWBALL: physicsGroups([G.REMOTE_SNOWBALL],  [G.WORLD, G.PLAYER]),
//     WATER:           physicsGroups([G.WATER],           [G.CAMERA_SENSOR]),
//     CAMERA:         physicsGroups([G.CAMERA],          [G.WORLD]),
//     CAMERA_SENSOR:   physicsGroups([G.CAMERA_SENSOR],   [G.WATER]),
// };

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
  shadowRadius: 2,
  shadowBlurSamples: 25,
  shadowCastingRange: 150,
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
  GROUND_RAY_FILTER: (0x8000 << 16) | 0x0001,  // Ray-only: detects GROUND group only
  ITEM:              (0x0040 << 16) | 0x0002,  // Group 6, only triggers with PLAYER (0x0002)
  REMOTE_SNOWBALL:   (0x0040 << 16) | 0x0003,  // Group 6, 로컬 플레이어(PLAYER)와만 충돌
  REMOTE_PLAYER:     (0x0080 << 16) | 0xffff,  // Group 7, interacts with everything
  // 대쉬 중 PLAYER 캐릭터 컨트롤러가 REMOTE_PLAYER만 무시하도록: membership은 PLAYER와 동일,
  // filter는 PLAYER의 0xffff에서 REMOTE_PLAYER 비트(0x0080)만 제외
  PLAYER_IGNORE_REMOTE: (0x0002 << 16) | 0xff7f,
} as const;

export const planetSettings = {
  radius: 500
}
