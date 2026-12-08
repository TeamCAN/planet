import type { ControlSettings } from '@/features/accounts/settings/types';
export function mouseLook(dx: number, dy: number, controls: Pick<ControlSettings, 'mouseSensitivity' | 'invertY'>) {
  return { yaw: -dx * controls.mouseSensitivity, pitch: -dy * controls.mouseSensitivity * (controls.invertY ? -1 : 1) };
}
