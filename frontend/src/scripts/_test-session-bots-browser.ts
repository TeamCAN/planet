import { io, type Socket } from 'socket.io-client';
import { SessionBotsWorkerClient } from '../features/network/debug/SessionBotsWorkerClient';
import { socketUrl } from '../global/utils/backendOrigin';
import type { NetworkTransform } from '../features/network/types';

// Explicit opt-in: creates isolated temporary rooms/guests on the configured server.
export async function testSessionBotsWorker() {
  const key = import.meta.env.VITE_FIREBASE_API_KEY;
  const identity = async (action: string, data: object) => {
    const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${action}?key=${encodeURIComponent(key)}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`Test host identity ${action}: ${response.status}`);
    return response.json();
  };
  const event = <T,>(socket: Socket, name: string, send: () => void): Promise<T> => new Promise((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); socket.off(name, ok); socket.off('session:error', fail); socket.off('connect_error', connectionFailed); };
    const ok = (data: T) => { cleanup(); resolve(data); };
    const fail = (data: { code: string }) => { cleanup(); reject(new Error(data.code)); };
    const connectionFailed = () => { cleanup(); reject(new Error('Test host connection failed')); };
    const timer = setTimeout(() => { cleanup(); reject(new Error(`Test host timeout: ${name}`)); }, 15000);
    socket.on(name, ok); socket.on('session:error', fail); socket.on('connect_error', connectionFailed); send();
  });
  const results: string[] = [];
  for (const planet of ['PLANET', 'EMBER_PLANET']) {
    const account = await identity('signUp', { returnSecureToken: true });
    const host = io(socketUrl, { autoConnect: false, transports: ['websocket'], reconnection: false,
      query: { token: account.idToken, freshSession: 'true', snowProtocolVersion: '2', activityProtocolVersion: '2' } });
    let client: SessionBotsWorkerClient | undefined;
    try {
      await event(host, 'session:list', () => host.connect());
      const joined = await event<{ sessionId: string }>(host, 'session:joined', () => host.emit('session:create', {
        planet, sessionName: `WorkerIntegration-${Date.now()}`, maxPlayers: 20, autoMatch: false, inviteOnly: false,
      }));
      let received = false;
      host.on('world:state', (packet: { transforms: Record<string, NetworkTransform> }) => {
        received ||= Object.entries(packet.transforms ?? {}).some(([id, pose]) => id !== account.localId && pose.scene === planet);
      });
      client = new SessionBotsWorkerClient({ apiKey: key, url: socketUrl,
        currentSession: () => ({ roomId: joined.sessionId, planet }),
        planPose: () => ({ scene: planet, position: { x: 0, y: 510, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } }),
      });
      client.spawn(1);
      const deadline = Date.now() + 25000;
      while (Date.now() < deadline && (!received || client.state.busy)) await new Promise(resolve => setTimeout(resolve, 50));
      if (!received || client.state.count !== 1) throw new Error(`Worker peer not observed on ${planet}: ${client.state.message}`);
      client.stop();
      while (client.state.busy && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
      if (client.state.busy || Number(client.state.count) !== 0 || client.state.message.includes('실패')) throw new Error('Worker cleanup failed');
      results.push(`${planet}: real worker peer joined, world transform observed, owned guest deleted`);
    } finally {
      client?.stop(); host.emit('session:leave', {}); host.disconnect();
      await identity('delete', { idToken: account.idToken });
    }
  }
  return results;
}
