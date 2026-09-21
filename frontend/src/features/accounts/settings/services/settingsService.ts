import { apiRequest } from '@/global/services/apiClient';
import { validateUserSettings } from '../validateUserSettings';
import type { UpdateSettingsRequest, UserSettingsV2 } from '../types';
const path = '/api/users/me/settings';
export async function getMySettings(uid: string, signal: AbortSignal): Promise<UserSettingsV2> {
  const data = await apiRequest<unknown>(uid, path, { signal });
  validateUserSettings(data); return data;
}
export async function patchMySettings(uid: string, request: UpdateSettingsRequest, signal: AbortSignal): Promise<UserSettingsV2> {
  const data = await apiRequest<unknown>(uid, path, { method: 'PATCH', body: JSON.stringify(request), signal });
  validateUserSettings(data); return data;
}
