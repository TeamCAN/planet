import { ApiError } from './ApiError';

export interface TokenUser { uid: string; getIdToken(forceRefresh?: boolean): Promise<string> }
export function createApiRequest(deps: {
  currentUser(): TokenUser | null;
  fetch: typeof fetch;
  baseUrl: string;
}) {
  return async function request<T>(uid: string, path: string, init: RequestInit = {}): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const user = deps.currentUser();
      if (!user || user.uid !== uid || init.signal?.aborted) throw new DOMException('Account changed', 'AbortError');
      const token = await user.getIdToken(attempt === 1);
      if (deps.currentUser()?.uid !== uid || init.signal?.aborted) throw new DOMException('Account changed', 'AbortError');
      const response = await deps.fetch(deps.baseUrl + path, {
        ...init, credentials: 'include', cache: 'no-store',
        headers: { ...init.headers, 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      });
      if (init.signal?.aborted || deps.currentUser()?.uid !== uid) throw new DOMException('Account changed', 'AbortError');
      if (response.status === 401 && attempt === 0) continue;
      if (response.status === 204) return undefined as T;
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new ApiError(response.status, body && typeof body === 'object' ? body : {});
      return body as T;
    }
    throw new ApiError(401, { code: 'AUTH_REQUIRED' });
  };
}
