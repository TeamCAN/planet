import type { KeyboardControlsEntry } from "@react-three/drei";
import { useKeyboardControls } from "@react-three/drei";

/**
 * Helper to generate a Rapier collision group bitmask
 *
 * @param membership - array of group indices this object belongs to (0-15)
 * @param filter     - array of group indices to detect collisions with (0-15)
 * @returns 32-bit integer to pass to the Rapier collisionGroups prop
 */
export function physicsGroups(membership: number[], filter: number[]): number {
    const m = membership.reduce((acc, g) => acc | (1 << g), 0);
    const f = filter.reduce((acc, g) => acc | (1 << g), 0);
    return (m << 16) | f;
}

// ─── Group indices ────────────────────────────────────────────────────────────
export const G = {
    WORLD:           0, // Terrain, planet, fixed objects
    PLAYER:          1, // Local player
    REMOTE_PLAYER:   2, // Remote player
    SNOWBALL:        3, // My snowball
    REMOTE_SNOWBALL: 4, // Opponent's snowball
    WATER: 5, // Water
    CAMERA: 6,
    CAMERA_SENSOR: 7, // Sensor for collision detection
} as const;

// ─── Collision rules ───────────────────────────────────────────────────────────
// PLAYER        : collides with terrain, remote player, opponent's snowball (excludes my snowball)
// REMOTE_PLAYER : collides with terrain, local player, my snowball (excludes opponent's snowball)
// SNOWBALL      : collides with terrain, remote player (excludes local player)
// REMOTE_SNOWBALL: collides with terrain, local player (excludes remote player)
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

export type KeyboardControlType =
    | "left"
    | "right"
    | "forward"
    | "backward"
    | "up"
    | "down"
    | "boost"
    | "prone";

export { useKeyboardControls };

export const PLAYER_CONTROL_BINDINGS = {
    boost: {label: "Shift", keys: ["ShiftLeft", "ShiftRight"]},
    prone: {label: "Z", keys: ["KeyZ"]},
};

export const keyboardControlMap: KeyboardControlsEntry<KeyboardControlType>[] = [
    {name: "left", keys: ["KeyA"]},
    {name: "right", keys: ["KeyD"]},
    {name: "forward", keys: ["KeyW"]},
    {name: "backward", keys: ["KeyS"]},
    {name: "up", keys: ["Space"]},
    {name: "down", keys: ["KeyC"]},
    {name: "boost", keys: PLAYER_CONTROL_BINDINGS.boost.keys},
    {name: "prone", keys: PLAYER_CONTROL_BINDINGS.prone.keys},
]

export const renderSettings = {
  shadowMapType: 'soft' as const,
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
  REMOTE_SNOWBALL:   (0x0040 << 16) | 0x0007,  // Group 6, 로컬 플레이어와 눈덩이에 충돌
  REMOTE_PLAYER:     (0x0080 << 16) | 0xffff,  // Group 7, interacts with everything
  PLAYER_INVULNERABLE:        (0x0800 << 16) | 0xffff,  // Group 11, 피격 판정에서 제외된 로컬 플레이어
  REMOTE_PLAYER_INVULNERABLE: (0x1000 << 16) | 0xffff,  // Group 12, 피격 판정에서 제외된 원격 플레이어
  REMOTE_SNOWBALL_GHOST:      (0x2000 << 16) | 0x0001,  // Group 13, 지형 외 충돌에서 제외된 원격 눈덩이
  TARGET_DUMMY:      (0x0100 << 16) | 0xffff,  // Group 8, TPS hitscan target dummy
  ENEMY:             (0x0400 << 16) | 0xffff,  // Group 10, local enemy bodies
  // 대쉬 중 PLAYER 캐릭터 컨트롤러가 REMOTE_PLAYER만 무시하도록: membership은 PLAYER와 동일,
  // filter는 PLAYER의 0xffff에서 REMOTE_PLAYER 비트(0x0080)만 제외
  PLAYER_IGNORE_REMOTE: (0x0002 << 16) | 0xff7f,
  GRENADE:           (0x0200 << 16) | 0x008b,
  GRENADE_IGNORE_PLAYER: (0x0200 << 16) | 0x0089,
  GRENADE_IGNORE_REMOTE_PLAYER: (0x0200 << 16) | 0x000b,
} as const;

export const planetSettings = {
  radius: 500
}

// Caps a single frame's delta so a hitch/stutter (GC pause, asset load, etc.) can't
// dump multiple seconds of elapsed time into one physics/gameplay update at once
// (e.g. snowball rollingTime jumping and instantly growing the radius).
export const MAX_FRAME_DELTA = 1 / 20;
