import { io, type Socket } from 'socket.io-client';
import type { NetworkTransform, RoomDocument } from '../types';
import { ACTIVITY_PROTOCOL_VERSION } from '../activityConnection';
import { SNOW_ALGORITHM_VERSION } from '../snowProtocol';

export interface BotSession { roomId: string; planet: string }
interface Account { idToken: string; localId: string }
interface Bot {
  account?: Account; socket?: Socket; generation: string; lease: string;
  leaseAt: number; probing: boolean; pose: NetworkTransform;
  dead: boolean; healthRevision: number; respawnAt: number;
}
interface Dependencies {
  apiKey: string;
  url: string;
  currentSession: () => BotSession | null;
  planPose: (planet: string) => NetworkTransform;
  connect?: typeof io;
  fetch?: typeof fetch;
}

// Separate REST identities leave the human's Firebase login untouched. Only
// identities/sockets owned by this controller are removed on cleanup.
export class SessionTestBots {
  private readonly deps: Dependencies;
  private readonly listeners = new Set<() => void>();
  private bots: Bot[] = [];
  private session: BotSession | null = null;
  private joining: Promise<void> | null = null;
  private stopping: Promise<void> | null = null;
  private abort = new AbortController();
  private timer?: ReturnType<typeof setInterval>;
  private expiry?: ReturnType<typeof setTimeout>;
  state = { count: 0, busy: false, message: '현재 방에 랜덤 배치합니다 (30분 유지)' };

  constructor(deps: Dependencies) { this.deps = deps; }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private publish(message: string, busy = this.state.busy) {
    this.state = { count: this.bots.filter(bot => bot.generation && bot.socket?.connected).length, busy, message };
    this.listeners.forEach(listener => listener());
  }
  private validSession() {
    const current = this.deps.currentSession();
    return current && current.roomId === this.session?.roomId && current.planet === this.session.planet;
  }
  private ensureActive() {
    if (this.abort.signal.aborted || !this.validSession()) throw new Error('방 또는 행성이 변경되어 소환을 중단했습니다');
  }
  private async identity(action: 'signUp' | 'delete', body: object): Promise<Account> {
    const response = await (this.deps.fetch ?? fetch)(
      `https://identitytoolkit.googleapis.com/v1/accounts:${action}?key=${encodeURIComponent(this.deps.apiKey)}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000) });
    const data = await response.json();
    if (!response.ok) throw new Error(`봇 인증 실패: ${data.error?.message ?? response.status}`);
    return data as Account;
  }
  private event<T>(socket: Socket, name: string, emit: () => void): Promise<T> {
    return new Promise((resolve, reject) => {
      const signal = this.abort.signal;
      const cleanup = () => {
        clearTimeout(timer); socket.off(name, success); socket.off('session:error', failure);
        socket.off('connect_error', disconnected); socket.off('disconnect', disconnected);
        signal.removeEventListener('abort', cancelled);
      };
      const success = (value: T) => { cleanup(); resolve(value); };
      const failure = (value: { code?: string }) => { cleanup(); reject(new Error(`봇 입장 실패: ${value.code ?? 'UNKNOWN'}`)); };
      const disconnected = () => { cleanup(); reject(new Error('봇 서버 연결 실패')); };
      const cancelled = () => { cleanup(); reject(new Error('봇 소환을 중단했습니다')); };
      const timer = setTimeout(() => { cleanup(); reject(new Error('봇 서버 응답 시간 초과')); }, 15000);
      socket.on(name, success); socket.on('session:error', failure);
      socket.on('connect_error', disconnected); socket.on('disconnect', disconnected);
      signal.addEventListener('abort', cancelled, { once: true });
      if (signal.aborted) cancelled(); else emit();
    });
  }
  private async newBot(): Promise<{ bot: Bot; sessions: RoomDocument[] }> {
    this.ensureActive();
    const bot: Bot = { generation: '', lease: '', leaseAt: 0, probing: false, dead: false, healthRevision: -1, respawnAt: 0,
      pose: this.deps.planPose(this.session!.planet) };
    this.bots.push(bot);
    bot.account = await this.identity('signUp', { returnSecureToken: true });
    // A stop during signup must still retain the newly created account for deletion.
    this.ensureActive();
    bot.socket = (this.deps.connect ?? io)(this.deps.url, {
      autoConnect: false, transports: ['websocket'], reconnection: false,
      query: { token: bot.account.idToken, freshSession: 'true',
        snowProtocolVersion: String(SNOW_ALGORITHM_VERSION), activityProtocolVersion: String(ACTIVITY_PROTOCOL_VERSION) },
    });
    bot.socket.on('disconnect', () => {
      if (bot.generation && !this.abort.signal.aborted) void this.stop('봇 연결이 끊어져 정리했습니다');
    });
    bot.socket.on('player:damage', (packet: { playerId: string; hp: number; healthRevision: number }) => {
      if (packet.playerId !== bot.account!.localId || packet.healthRevision < bot.healthRevision) return;
      bot.healthRevision = packet.healthRevision; bot.dead = packet.hp <= 0;
    });
    const result = await this.event<{ sessions: RoomDocument[] }>(bot.socket, 'session:list', () => bot.socket!.connect());
    return { bot, sessions: result.sessions };
  }
  spawn(count: number, password = ''): Promise<void> {
    if (this.joining || this.stopping) return Promise.resolve();
    const current = this.deps.currentSession();
    if (!current || !['PLANET', 'EMBER_PLANET'].includes(current.planet)) {
      this.publish('행성의 세션에 먼저 입장하세요', false); return Promise.resolve();
    }
    if (!this.deps.apiKey) { this.publish('Firebase 설정이 없습니다', false); return Promise.resolve(); }
    this.session = current;
    this.publish('봇 접속 준비 중', true);
    this.joining = this.add(Math.max(1, Math.min(19, Math.floor(count) || 1)), password)
      .catch(async error => {
        if (!this.abort.signal.aborted) {
          this.abort.abort(); clearInterval(this.timer); clearTimeout(this.expiry);
          await this.release();
          this.timer = undefined; this.expiry = undefined;
          if (!this.stopping) this.abort = new AbortController();
          this.publish(error instanceof Error ? error.message : '봇 소환 실패', false);
        }
      }).finally(() => { this.joining = null; });
    return this.joining;
  }
  private async add(count: number, password: string) {
    const existing = this.bots.find(bot => bot.generation && bot.socket?.connected);
    const firstPeer = existing ? undefined : await this.newBot();
    const sessions = existing ? (await this.event<{ sessions: RoomDocument[] }>(existing.socket!, 'session:list',
      () => existing.socket!.emit('session:list', {}))).sessions : firstPeer!.sessions;
    this.ensureActive();
    const room = sessions.find(room => room.sessionId === this.session!.roomId && room.planet === this.session!.planet);
    if (!room) throw new Error('현재 방을 찾을 수 없습니다');
    if (room.inviteOnly && !password) throw new Error('비공개 방은 방 비밀번호를 입력하세요');
    const seats = Math.min(count, room.maxPlayers - room.members.length);
    if (seats <= 0) {
      if (!existing) await this.release();
      this.publish('현재 방에 빈자리가 없습니다', false);
      return;
    }
    if (!this.timer) this.timer = setInterval(() => this.tick(), 50);
    if (!this.expiry) this.expiry = setTimeout(() => { void this.stop('30분이 지나 봇을 정리했습니다'); }, 30 * 60000);
    for (let index = 0; index < seats; index++) {
      const bot = index === 0 && firstPeer ? firstPeer.bot : (await this.newBot()).bot;
      this.ensureActive();
      const joined = await this.event<{ generation: string }>(bot.socket!, 'session:joined', () => bot.socket!.emit('session:join', {
        sessionId: this.session!.roomId, planet: this.session!.planet, invitePassword: password || undefined,
      }));
      bot.generation = joined.generation;
      bot.socket!.emit('network:message', { type: 'nameTagSync', generation: bot.generation,
        data: { peerId: bot.account!.localId, displayName: `TestBot${String(this.bots.indexOf(bot) + 1).padStart(2, '0')}` } });
      this.publish(`랜덤 배치 중 ${index + 1}/${seats}`);
    }
    this.publish(`${this.state.count}명 랜덤 배치 완료${seats < count ? ' (빈자리까지만 소환)' : ''}`, false);
  }
  private tick() {
    if (!this.validSession()) { void this.stop('방 또는 행성이 변경되어 봇을 정리했습니다'); return; }
    const now = Date.now();
    for (const bot of this.bots) {
      if (!bot.generation || !bot.socket?.connected) continue;
      if (!bot.probing && now - bot.leaseAt >= 250) {
        bot.probing = true;
        bot.socket.timeout(2000).emit('network:activityProbe', { generation: bot.generation },
          (error: Error | null, reply?: { generation: string; activityLease: string }) => {
            bot.probing = false;
            if (!error && reply?.generation === bot.generation) { bot.lease = reply.activityLease; bot.leaseAt = now; }
          });
      }
      if (!bot.lease || now - bot.leaseAt >= 2000) continue;
      if (bot.dead) {
        if (now >= bot.respawnAt) {
          bot.socket.emit('network:message', { type: 'playerRespawnRequest', generation: bot.generation, activityLease: bot.lease, data: {} });
          bot.respawnAt = now + 1200;
        }
        continue;
      }
      bot.socket.emit('network:message', { type: 'transform', senderId: bot.account!.localId,
        generation: bot.generation, activityLease: bot.lease, data: bot.pose });
    }
  }
  private async release() {
    const bots = this.bots.splice(0);
    bots.forEach(bot => { if (bot.socket?.connected) bot.socket.emit('session:leave', {}); bot.socket?.disconnect(); });
    const results = await Promise.allSettled(bots.map(bot => bot.account
      ? this.identity('delete', { idToken: bot.account.idToken }) : Promise.resolve()));
    return results.some(result => result.status === 'rejected');
  }
  stop(message = '봇을 모두 제거했습니다'): Promise<void> {
    if (this.stopping) return this.stopping;
    this.abort.abort(); clearInterval(this.timer); clearTimeout(this.expiry); this.timer = undefined; this.expiry = undefined;
    this.bots.forEach(bot => bot.socket?.disconnect());
    this.publish('봇 정리 중', true);
    this.stopping = (async () => {
      await this.joining;
      const failed = await this.release();
      this.session = null; this.abort = new AbortController();
      this.publish(failed ? `${message} (일부 임시 계정 삭제 실패)` : message, false);
    })().finally(() => { this.stopping = null; });
    return this.stopping;
  }
}
