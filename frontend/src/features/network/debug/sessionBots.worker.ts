import { SessionTestBots, type BotSession } from './SessionTestBots';
import type { NetworkTransform } from '../types';

let session: BotSession | null = null;
let poses: NetworkTransform[] = [];
let bots: SessionTestBots | undefined;

self.onmessage = (event: MessageEvent<{
  type: 'spawn' | 'stop'; apiKey: string; url: string; session: BotSession;
  poses: NetworkTransform[]; count: number; password: string; message?: string;
}>) => {
  const request = event.data;
  if (request.type === 'stop') {
    session = null;
    void bots?.stop(request.message);
    return;
  }
  session = request.session; poses = [...request.poses];
  if (!bots) {
    bots = new SessionTestBots({ apiKey: request.apiKey, url: request.url,
      currentSession: () => session,
      planPose: () => {
        const pose = poses.shift();
        if (!pose) throw new Error('랜덤 생성 위치가 부족합니다');
        return pose;
      } });
    bots.subscribe(() => self.postMessage(bots!.state));
  }
  void bots.spawn(request.count, request.password);
};
