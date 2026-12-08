import { io, type Socket } from 'socket.io-client';
import { getIdToken } from '@/features/accounts/auth/services/authService';
import { socketUrl } from '@/global/utils/backendOrigin';
import { SNOW_ALGORITHM_VERSION } from '../snowProtocol';
import { ACTIVITY_PROTOCOL_VERSION } from '../activityConnection';

export const createSocketClient = async (): Promise<Socket> => {
  // The backend (netty-socketio) checks authorization during the initial HTTP handshake,
  // before it has received the client's CONNECT/auth packet — so a token passed via the
  // `auth` option arrives too late to be seen. It must be sent as a URL query param instead.
  const token = await getIdToken();
  const socket = io(socketUrl, {
    autoConnect: false,
    transports: ['websocket'],
    query: { token, freshSession: 'true', snowProtocolVersion: String(SNOW_ALGORITHM_VERSION),
      activityProtocolVersion: String(ACTIVITY_PROTOCOL_VERSION) },
    reconnection: true,
  });
  socket.io.on('reconnect_attempt', () => {
    // A temporary transport reconnect may resume; a new page starts clean.
    socket.io.opts.query = { ...socket.io.opts.query, freshSession: 'false' };
    void getIdToken().then((freshToken) => {
      socket.io.opts.query = { ...socket.io.opts.query, token: freshToken, freshSession: 'false' };
    });
  });
  return socket;
};
