import { io, type Socket } from 'socket.io-client';
import { getIdToken } from '@/features/accounts/auth/services/authService';

const socketUrl = import.meta.env.VITE_SOCKET_URL ?? 'http://localhost:9092';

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
