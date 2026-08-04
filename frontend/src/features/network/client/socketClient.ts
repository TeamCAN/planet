import { io, type Socket } from 'socket.io-client';
import { getIdToken } from '@/features/accounts/auth/services/authService';
import { socketUrl } from '@/global/utils/backendOrigin';

export const createSocketClient = async (): Promise<Socket> => {
  const socket = io(socketUrl, {
    autoConnect: false,
    transports: ['websocket'],
    auth: { token: await getIdToken() },
    reconnection: true,
  });
  socket.io.on('reconnect_attempt', () => {
    void getIdToken().then((token) => { socket.auth = { token }; });
  });
  return socket;
};
