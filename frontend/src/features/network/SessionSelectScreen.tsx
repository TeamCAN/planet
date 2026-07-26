import { useCallback, useEffect, useMemo, useState } from 'react';
import HtmlButton from '@/features/ui/components/HtmlButton';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import type { NetworkRole } from '@/features/network/types';
import { roomService, type RoomDocument } from '@/features/network/services/RoomService';
import '@/features/ui/styles/session-select-screen.css';

interface SessionSelectScreenProps {
  playerId: string;
  role: NetworkRole;
  roomId: string;
  connectedPeers: string[];
  createRoom: (roomName: string, options?: { autoMatch?: boolean; inviteOnly?: boolean; invitePassword?: string }) => Promise<string>;
  joinRoom: (roomId: string, invitePassword?: string) => Promise<void>;
  leaveRoom: () => Promise<void>;
  onClose?: () => void;
}

const formatTime = (value: number) => {
  if (!value) return '-';
  return new Intl.DateTimeFormat('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(value);
};

export function SessionSelectScreen({
  playerId,
  role,
  roomId,
  connectedPeers,
  createRoom,
  joinRoom,
  leaveRoom,
  onClose,
}: SessionSelectScreenProps) {
  const setCurrentScene = useSceneStore((state) => state.setCurrentScene);
  const [sessions, setSessions] = useState<RoomDocument[]>([]);
  const [roomName, setRoomName] = useState('');
  const [inviteOnly, setInviteOnly] = useState(false);
  const [createPassword, setCreatePassword] = useState('');
  const [joinId, setJoinId] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');

  const currentSession = useMemo(
    () => sessions.find((session) => session.sessionId === roomId),
    [roomId, sessions],
  );
  const liveMemberCount = useMemo(() => {
    if (role === 'solo') return 1;
    return new Set([playerId, ...connectedPeers].filter(Boolean)).size;
  }, [connectedPeers, playerId, role]);

  const refreshSessions = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      if (roomId && playerId) {
        await roomService.heartbeatRoom(roomId).catch(() => undefined);
      }
      setSessions(await roomService.listRooms());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '세션 목록을 불러오지 못했습니다.');
    } finally {
      setIsLoading(false);
    }
  }, [playerId, roomId]);

  useEffect(() => {
    void refreshSessions();
  }, [refreshSessions]);

  const runAction = async (action: () => Promise<void>) => {
    setIsBusy(true);
    setError('');
    try {
      await action();
      await refreshSessions();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '세션 작업 중 오류가 발생했습니다.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleCreate = () => runAction(async () => {
    const password = createPassword.trim();
    if (inviteOnly && !password) {
      setError('초대 전용 세션은 비밀번호가 필요합니다.');
      return;
    }

    await createRoom(roomName.trim() || '새 세션', {
      inviteOnly,
      invitePassword: inviteOnly ? password : undefined,
    });
    setRoomName('');
    setCreatePassword('');
  });

  const handleJoin = (targetRoomId: string) => runAction(async () => {
    if (targetRoomId === roomId) {
      setError('이미 참가 중인 세션입니다.');
      return;
    }
    if (role !== 'solo') {
      await leaveRoom();
    }
    await joinRoom(targetRoomId, joinPassword.trim() || undefined);
    setJoinId('');
    setJoinPassword('');
  });

  const handleLeave = () => runAction(leaveRoom);
  const handleEnterPlanet = () => {
    if (onClose) {
      onClose();
      return;
    }
    setCurrentScene('PLANET');
  };
  const handleSolo = async () => {
    if (role !== 'solo') {
      await runAction(leaveRoom);
    }
    if (onClose) {
      onClose();
      return;
    }
    setCurrentScene('PLANET');
  };

  return (
    <div className={`ss${onClose ? ' ss--modal' : ''}`}>
      <div className="ss__backdrop" />
      <main className="ss__shell">
        <header className="ss__header">
          <div>
            <p className="ss__kicker">멀티플레이</p>
            <h1 className="ss__title">세션 선택</h1>
          </div>
          <HtmlButton variant="text" size="sm" type="button" onClick={onClose ?? (() => setCurrentScene('PLANET_SELECT'))}>
            {onClose ? '닫기' : '뒤로'}
          </HtmlButton>
        </header>

        <section className="ss__status" aria-label="현재 네트워크 상태">
          <div>
            <span className="ss__label">피어 ID</span>
            <strong>{playerId || '준비 중'}</strong>
          </div>
          <div>
            <span className="ss__label">모드</span>
            <strong>{role === 'solo' ? '솔로' : role === 'host' ? '호스트' : '참가자'}</strong>
          </div>
          <div>
            <span className="ss__label">인원</span>
            <strong>{liveMemberCount}</strong>
          </div>
        </section>

        {error && <p className="ss__error">{error}</p>}

        <section className="ss__controls" aria-label="세션 제어">
          <div className="ss__control-block">
            <label className="ss__label" htmlFor="session-name">세션 만들기</label>
            <div className="ss__row">
              <input
                id="session-name"
                value={roomName}
                onChange={(event) => setRoomName(event.target.value)}
                placeholder="세션 이름"
                maxLength={40}
              />
              <HtmlButton type="button" size="sm" onClick={handleCreate} disabled={isBusy || !playerId}>
                만들기
              </HtmlButton>
            </div>
            <label className="ss__check">
              <input
                type="checkbox"
                checked={inviteOnly}
                onChange={(event) => setInviteOnly(event.target.checked)}
              />
              초대 전용
            </label>
            {inviteOnly && (
              <input
                value={createPassword}
                onChange={(event) => setCreatePassword(event.target.value)}
                placeholder="초대 비밀번호"
                maxLength={64}
                type="password"
              />
            )}
          </div>

          <div className="ss__control-block">
            <label className="ss__label" htmlFor="session-id">ID로 참가</label>
            <div className="ss__row">
              <input
                id="session-id"
                value={joinId}
                onChange={(event) => setJoinId(event.target.value)}
                placeholder="세션 ID"
              />
              <HtmlButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => handleJoin(joinId.trim())}
                disabled={isBusy || !joinId.trim() || joinId.trim() === roomId || !playerId}
              >
                {joinId.trim() === roomId ? '참가 중' : '참가'}
              </HtmlButton>
            </div>
            <input
              value={joinPassword}
              onChange={(event) => setJoinPassword(event.target.value)}
              placeholder="초대 전용 세션 비밀번호"
              maxLength={64}
              type="password"
            />
          </div>
        </section>

        <section className="ss__active" aria-label="선택된 세션">
          {role === 'solo' ? (
            <div>
              <span className="ss__label">선택된 세션 없음</span>
              <p>솔로로 시작하거나 세션에 참가하면 행성에 입장할 수 있습니다.</p>
            </div>
          ) : (
            <div>
              <span className="ss__label">현재 세션</span>
              <p>{currentSession?.sessionName ?? roomId}</p>
              <code>{roomId}</code>
            </div>
          )}
          <div className="ss__active-actions">
            {role !== 'solo' && (
              <HtmlButton type="button" size="sm" variant="danger" onClick={handleLeave} disabled={isBusy}>
                나가기
              </HtmlButton>
            )}
            <HtmlButton type="button" size="sm" variant="ghost" onClick={handleSolo} disabled={isBusy}>
              솔로
            </HtmlButton>
            <HtmlButton type="button" size="sm" onClick={handleEnterPlanet} disabled={isBusy || !playerId}>
              행성 입장
            </HtmlButton>
          </div>
        </section>

        <section className="ss__list" aria-label="참가 가능한 세션">
          <div className="ss__list-head">
            <h2>열린 세션</h2>
            <HtmlButton type="button" size="sm" variant="overlay" onClick={refreshSessions} disabled={isLoading}>
              {isLoading ? '불러오는 중' : '새로고침'}
            </HtmlButton>
          </div>

          {sessions.length === 0 ? (
            <p className="ss__empty">아직 열린 세션이 없습니다.</p>
          ) : (
            <div className="ss__items">
              {sessions.map((session) => {
                const isCurrent = session.sessionId === roomId;
                const memberCount = isCurrent ? liveMemberCount : session.members.length;
                const isFull = memberCount >= session.maxPlayers;

                return (
                  <article className={`ss__item${isCurrent ? ' ss__item--active' : ''}`} key={session.sessionId}>
                    <div>
                      <h3>{session.sessionName}</h3>
                      <p>
                        {session.inviteOnly ? '초대 전용' : '공개'} · {memberCount}/{session.maxPlayers}명 · {formatTime(session.updatedAt)}
                      </p>
                      <code>{session.sessionId}</code>
                    </div>
                    <HtmlButton
                      type="button"
                      size="sm"
                      variant={isCurrent ? 'ghost' : 'primary'}
                      onClick={() => handleJoin(session.sessionId)}
                      disabled={isBusy || !playerId || isCurrent || isFull}
                    >
                      {isCurrent ? '선택됨' : isFull ? '가득 참' : '참가'}
                    </HtmlButton>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
