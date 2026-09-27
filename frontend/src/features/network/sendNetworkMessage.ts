import type { Socket } from 'socket.io-client';
import type { NetworkMessage } from './types';
import { ActivityConnection, isPlayerActivity } from './activityConnection';
import { socketEvents } from './client/socketEvents';

export function sendNetworkMessage(socket: Socket, message: NetworkMessage, generation: string,
  connection: ActivityConnection, worldReady: boolean, now: number): boolean {
  if (!socket.connected || !generation || connection.expired(now)) return false;
  const lease = connection.token(now);
  if (isPlayerActivity(message.type) && (!lease || !worldReady)) return false;
  // Related one-shot messages share a JS turn. volatile would discard the second during drain.
  socket.emit(socketEvents.networkMessage, { ...message, generation, activityLease: lease });
  return true;
}
