import { createDefaultRearViewSettings } from '@/features/accounts/settings/constants';
import type { RearViewSettings } from '@/features/accounts/settings/types';

export const REAR_VIEW_TARGET_WIDTH = 512;
export const REAR_VIEW_TARGET_HEIGHT = 160;
export const REAR_VIEW_ASPECT = REAR_VIEW_TARGET_WIDTH / REAR_VIEW_TARGET_HEIGHT;
export interface RearViewInsets { top: number; right: number; bottom: number; left: number }
const NO_INSETS: RearViewInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const DEFAULT_SETTINGS = createDefaultRearViewSettings();
const WIDTHS = { tiny: 120, small: 240, medium: 300, large: 360 };

export function getRearViewRect(
  width: number, height: number, scale = 1, settings: RearViewSettings = DEFAULT_SETTINGS, insets: RearViewInsets = NO_INSETS,
) {
  const leftEdge = Math.min(insets.left + 12, (width - 1) / 2);
  const rightEdge = Math.min(insets.right + 12, (width - 1) / 2);
  const topEdge = Math.min(insets.top + 12, (height - 1) / 2);
  const bottomEdge = Math.min(insets.bottom + 12, (height - 1) / 2);
  const baseWidth = Math.max(1, Math.min(WIDTHS[settings.size], width - leftEdge - rightEdge, (height - topEdge - bottomEdge) * REAR_VIEW_ASPECT));
  const baseHeight = baseWidth / REAR_VIEW_ASPECT;
  if (settings.customPosition) {
    const left = Math.max(leftEdge, Math.min(width * settings.customPosition.x - baseWidth / 2, width - rightEdge - baseWidth));
    const top = Math.max(topEdge, Math.min(height * settings.customPosition.y - baseHeight / 2, height - bottomEdge - baseHeight));
    return { left: left + baseWidth * (1 - scale) / 2, top: top + baseHeight * (1 - scale) / 2,
      width: baseWidth * scale, height: baseHeight * scale };
  }
  const anchor = settings.position === 'top-left' ? 0 : settings.position === 'top-right' ? 1 : 0.5;
  const presetLeft = leftEdge + (width - leftEdge - rightEdge - baseWidth) * anchor;
  const baseLeft = Math.max(leftEdge, Math.min(presetLeft + width * settings.horizontalOffset, width - rightEdge - baseWidth));
  const compassWidth = Math.min(540, width * (width <= 680 ? 0.68 : 0.52));
  const overlapsCompass = baseLeft < (width + compassWidth) / 2 && baseLeft + baseWidth > (width - compassWidth) / 2;
  const minimumTop = overlapsCompass ? Math.max(100, insets.top + 90) : topEdge;
  const top = Math.max(topEdge, Math.min(Math.max(height * settings.topMargin, minimumTop), height - baseHeight - bottomEdge));
  return {
    left: baseLeft + baseWidth * (1 - scale) * anchor,
    top,
    width: baseWidth * scale,
    height: baseHeight * scale,
  };
}
