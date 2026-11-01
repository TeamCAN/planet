// Input -> camera -> default-priority visual/animation updates -> shot -> render.
// Positive callbacks are safe here because PostProcessingManager owns rendering.
export const FRAME_PRIORITY = {
  weaponInput: -4,
  camera: -3,
  weaponSimulation: -2,
  hitscan: 0.5,
  heldWeapon: 0.75,
  remoteAvatarCulling: 0.9,
  render: 1,
  rearView: 1.1,
} as const;
