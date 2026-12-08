import { validateGraphicsSettings } from '@/features/graphic/settings/validateGraphicsSettings';
import type { SettingsChanges, UserSettingsV2 } from './types';
import { EMBER_CONTROL_IDS, SNOW_CONTROL_IDS, upgradeEmberSkills } from '@/features/ui/mobileLayout';
import { createDefaultHudSettings, createDefaultRearViewSettings } from './constants';

function object(value: unknown, keys: string[], partial = false): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('설정 객체가 필요합니다.');
  const record = value as Record<string, unknown>;
  if (Object.keys(record).some(key => !keys.includes(key)) ||
    (!partial && keys.some(key => !Object.hasOwn(record, key)))) throw new Error('잘못된 설정 필드입니다.');
  return record;
}
function number(value: unknown, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new Error('설정값 범위를 확인하세요.');
}
export function validateSettingsChanges(value: unknown): asserts value is SettingsChanges {
  const root = object(value, ['graphics', 'audio', 'controls', 'hud'], true);
  if ('graphics' in root) {
    const graphics = object(root.graphics, ['preset', 'values']);
    if (!['low', 'medium', 'high'].includes(graphics.preset as string)) throw new Error('잘못된 프리셋입니다.');
    validateGraphicsSettings(graphics.values);
  }
  if ('audio' in root) {
    const audio = object(root.audio, ['masterVolume', 'sfxVolume', 'musicVolume'], true);
    for (const value of Object.values(audio)) number(value, 0, 1);
  }
  if ('controls' in root) {
    const controls = object(root.controls, ['mouseSensitivity', 'invertY', 'mobileLayout'], true);
    if ('mouseSensitivity' in controls) number(controls.mouseSensitivity, 0.0001, 0.02);
    if ('invertY' in controls && typeof controls.invertY !== 'boolean') throw new Error('invertY는 boolean이어야 합니다.');
    if ('mobileLayout' in controls) {
      const layouts = object(controls.mobileLayout, ['snow', 'ember']);
      for (const [profile, ids] of [['snow', SNOW_CONTROL_IDS], ['ember', EMBER_CONTROL_IDS]] as const) {
        const layout = object(layouts[profile], [...ids]);
        for (const id of ids) {
          const point = object(layout[id], ['x', 'y']);
          number(point.x, 0, 1);
          number(point.y, 0, 1);
        }
      }
    }
  }
  if ('hud' in root) {
    const hud = object(root.hud, ['rearView'], true);
    if ('rearView' in hud) {
      const rear = object(hud.rearView, ['enabled', 'position', 'size', 'horizontalOffset', 'topMargin', 'customPosition'], true);
      if ('enabled' in rear && typeof rear.enabled !== 'boolean') throw new Error('rearView.enabled must be boolean');
      if ('position' in rear && !['top-left', 'top-center', 'top-right'].includes(rear.position as string)) throw new Error('Invalid rear view position');
      if ('size' in rear && !['tiny', 'small', 'medium', 'large'].includes(rear.size as string)) throw new Error('Invalid rear view size');
      if ('horizontalOffset' in rear) number(rear.horizontalOffset, -0.2, 0.2);
      if ('topMargin' in rear) number(rear.topMargin, 0.02, 0.25);
      if (rear.customPosition !== undefined && rear.customPosition !== null) {
        const point = object(rear.customPosition, ['x', 'y']);
        number(point.x, 0, 1); number(point.y, 0, 1);
      }
    }
  }
}
export function validateUserSettings(value: unknown): asserts value is UserSettingsV2 {
  const root = object(value, ['schemaVersion', 'revision', 'updatedAt', 'graphics', 'audio', 'controls', 'hud']);
  if (root.schemaVersion !== 2) throw new Error('지원하지 않는 설정 버전입니다.');
  for (const key of ['revision', 'updatedAt']) {
    number(root[key], 0, Number.MAX_SAFE_INTEGER);
    if (!Number.isSafeInteger(root[key])) throw new Error('잘못된 설정 메타데이터입니다.');
  }
  object(root.audio, ['masterVolume', 'sfxVolume', 'musicVolume']);
  object(root.controls, ['mouseSensitivity', 'invertY', 'mobileLayout']);
  const hud = object(root.hud, ['rearView']);
  const rear = object(hud.rearView, ['enabled', 'position', 'size', 'horizontalOffset', 'topMargin', 'customPosition'], true);
  if (['enabled', 'position', 'size', 'horizontalOffset', 'topMargin'].some(key => !Object.hasOwn(rear, key))) throw new Error('Incomplete rear view settings');
  validateSettingsChanges({ graphics: root.graphics, audio: root.audio, controls: root.controls, hud: root.hud });
}
/** Add only fields absent from pre-rear-view V2 documents; malformed existing values still fail validation. */
export function normalizeUserSettings(value: unknown): UserSettingsV2 {
  const root = object(value, ['schemaVersion', 'revision', 'updatedAt', 'graphics', 'audio', 'controls', 'hud'], true);
  const normalized = { ...root };
  if (!Object.hasOwn(root, 'hud')) normalized.hud = createDefaultHudSettings();
  else {
    const hud = object(root.hud, ['rearView'], true);
    if (!Object.hasOwn(hud, 'rearView')) normalized.hud = { rearView: createDefaultRearViewSettings() };
  }
  if (root.controls && typeof root.controls === 'object') {
    const controls = root.controls as Record<string, unknown>;
    const layout = controls.mobileLayout as Record<string, unknown> | undefined;
    if (layout && typeof layout === 'object') normalized.controls = {
      ...controls, mobileLayout: { ...layout, ember: upgradeEmberSkills(layout.ember) },
    };
  }
  validateUserSettings(normalized);
  return structuredClone(normalized);
}
export function mergeSettings(base: UserSettingsV2, changes: SettingsChanges): UserSettingsV2 {
  return structuredClone({ ...base, graphics: changes.graphics ?? base.graphics,
    audio: { ...base.audio, ...changes.audio }, controls: { ...base.controls, ...changes.controls },
    hud: { rearView: { ...base.hud.rearView, ...changes.hud?.rearView } } });
}
