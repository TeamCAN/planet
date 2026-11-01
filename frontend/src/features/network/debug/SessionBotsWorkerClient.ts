import type { BotSession, SessionTestBots } from './SessionTestBots';
import type { NetworkTransform } from '../types';

// Socket decoding and the 19 peers' timers stay off the game's render thread.
// Keep the worker alive on stop so in-flight guest creation can be cleaned up.
export class SessionBotsWorkerClient {
  private worker?: Worker;
  private readonly listeners = new Set<() => void>();
  private readonly options: {
    apiKey: string; url: string; currentSession: () => BotSession | null;
    planPose: (planet: string) => NetworkTransform;
  };
  state: SessionTestBots['state'] = { count: 0, busy: false, message: '현재 방에 랜덤 배치합니다 (30분 유지)' };
  constructor(options: SessionBotsWorkerClient['options']) { this.options = options; }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private publish(state: SessionTestBots['state']) { this.state = state; this.listeners.forEach(listener => listener()); }
  spawn(count: number, password = '') {
    if (this.state.busy) return;
    const session = this.options.currentSession();
    if (!session) { this.publish({ ...this.state, message: '행성의 세션에 먼저 입장하세요' }); return; }
    try {
      count = Math.max(1, Math.min(19, Math.floor(count) || 1));
      const poses = Array.from({ length: count }, () => this.options.planPose(session.planet));
      if (!this.worker) {
        this.worker = new Worker(new URL('./sessionBots.worker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = event => {
          const state = event.data as SessionTestBots['state'];
          this.publish(state);
          if (!state.busy && state.count === 0) { this.worker?.terminate(); this.worker = undefined; }
        };
        this.worker.onerror = () => {
          this.worker?.postMessage({ type: 'stop' });
          this.publish({ ...this.state, message: '봇 Worker 오류: 봇 제거 후 다시 시도하세요', busy: false });
        };
      }
      this.publish({ ...this.state, busy: true, message: '봇 접속 준비 중' });
      this.worker.postMessage({ type: 'spawn', apiKey: this.options.apiKey, url: this.options.url, session, poses, count, password });
    } catch (error) { this.publish({ ...this.state, busy: false, message: error instanceof Error ? error.message : '봇 생성 실패' }); }
  }
  stop(message?: string) {
    if (!this.worker) return;
    this.publish({ ...this.state, busy: true, message: '봇 정리 중' });
    this.worker.postMessage({ type: 'stop', message });
  }
}
