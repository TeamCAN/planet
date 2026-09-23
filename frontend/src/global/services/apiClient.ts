import { auth } from '@/db/firebase/config';
import { apiBaseUrl } from '@/global/utils/backendOrigin';
import { createApiRequest } from './createApiRequest';
export { ApiError } from './ApiError';

export const apiRequest = createApiRequest({
  currentUser: () => auth.currentUser,
  fetch: (...args) => fetch(...args),
  baseUrl: apiBaseUrl,
});
