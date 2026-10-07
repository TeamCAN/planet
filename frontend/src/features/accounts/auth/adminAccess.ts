import type { AuthUser } from '@/features/accounts/auth/types';

export function canUseDevelopmentMode(
  role: AuthUser['role'] | undefined,
  isGuest: boolean,
  useAdmin: boolean,
  isBackendUnreachable = false,
): boolean {
  return isBackendUnreachable || role === 'admin' || (!useAdmin && (role === 'player' || isGuest));
}
