import type { ControlSettings } from '@/features/accounts/settings/types';
export function mouseLook(dx: number, dy: number, controls: ControlSettings) {
  return { yaw: -dx * controls.mouseSensitivity, pitch: -dy * controls.mouseSensitivity * (controls.invertY ? -1 : 1) };
}
