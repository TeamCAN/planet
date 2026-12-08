import type { MobileControlId } from '@/features/ui/mobileLayout';

// Stroke-only 24x24 icons drawn by MobileControlIcon.
export type MobileIconShape = { d: string } | { cx: number; cy: number; r: number };

const BULLET: MobileIconShape[] = [{ d: 'M12 3c2 1.8 3 4 3 6.5V20H9V9.5C9 7 10 4.8 12 3zM9 15h6' }];

export const MOBILE_CONTROL_ICONS = {
  blink: [{ d: 'M13 2 5 14h6l-1 8 9-13h-7z' }],
  shield: [{ d: 'M12 3 4 6v6c0 4 4 7 8 9 4-2 8-5 8-9V6z' }],
  fire: BULLET,
  fireLeft: BULLET,
  aim: [{ cx: 12, cy: 12, r: 6.5 }, { d: 'M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5' }],
  jump: [{ d: 'M12 19V6M6.5 11.5 12 6l5.5 5.5M6 20h12' }],
  prone: [{ cx: 6, cy: 12, r: 2 }, { d: 'M9 15h11M10.5 12.5l4.5 1' }],
  reload: [{ d: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4.5H15' }],
  sprint: [{ d: 'M7 12.5 12 7.5l5 5M7 18l5-5 5 5' }],
} satisfies Partial<Record<MobileControlId, MobileIconShape[]>>;

export function mobileControlIcon(id: MobileControlId): MobileIconShape[] | undefined {
  return (MOBILE_CONTROL_ICONS as Partial<Record<MobileControlId, MobileIconShape[]>>)[id];
}
export const GRENADE_ICON: MobileIconShape[] = [{ cx: 12, cy: 14, r: 6 }, { d: 'M10 8V5.5h4V8M14 5.5l3-2' }];
