import { useCallback, useEffect, useState } from 'react';
import { getIdToken } from '@/features/accounts/auth/services/authService';
import { apiBaseUrl } from '@/global/utils/backendOrigin';
import { useAuthStore } from '@/features/accounts/auth/stores/useAuthStore';
import './admin.css';

type AdminUser = { uid: string; displayName?: string; email?: string; moderation?: { banned?: boolean; permanent?: boolean; expiresAt?: number; reason?: string } };
type Report = { id: string; reporterUid: string; targetUid: string; targetName: string; reason: string; details?: string; createdAt: number };
type ModerationLog = { targetUid: string; adminUid: string; action: string; reason?: string; createdAt: number };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await getIdToken()}`, ...init?.headers } });
  if (!response.ok) { const body = await response.json().catch(() => null); throw new Error(body?.message ?? '요청을 처리하지 못했습니다.'); }
  return response.status === 204 ? undefined as T : response.json() as Promise<T>;
}

export default function AdminPage() {
  const user = useAuthStore(state => state.user);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [logs, setLogs] = useState<ModerationLog[]>([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    const [nextUsers, nextReports, nextLogs] = await Promise.all([request<AdminUser[]>(`/api/admin/users?q=${encodeURIComponent(query)}`), request<Report[]>('/api/admin/reports'), request<ModerationLog[]>('/api/admin/moderation-logs')]);
    setUsers(nextUsers); setReports(nextReports); setLogs(nextLogs);
  }, [query]);
  useEffect(() => { void refresh().catch(e => setError(e.message)); }, [refresh]);
  if (!user || user.role !== 'admin') return <main className="admin-page"><h1>접근 권한이 없습니다</h1><p>관리자 계정으로 로그인해 주세요.</p><a href="/">게임으로 돌아가기</a></main>;
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(''); try { await action(); await refresh(); } catch (e) { setError(e instanceof Error ? e.message : '요청 실패'); } finally { setBusy(false); } };
  const ban = (target: AdminUser) => {
    const reason = window.prompt(`${target.displayName || target.uid} 차단 사유`); if (!reason?.trim()) return;
    const duration = window.prompt('차단 시간(시간)을 입력하세요. 영구 차단은 비워 둡니다.', '24'); if (duration === null) return;
    const durationHours = duration.trim() ? Number(duration) : null;
    if (durationHours !== null && (!Number.isFinite(durationHours) || durationHours <= 0)) { setError('차단 시간은 0보다 큰 숫자로 입력해 주세요.'); return; }
    void run(async () => { await request(`/api/admin/users/${encodeURIComponent(target.uid)}/ban`, { method: 'POST', body: JSON.stringify({ reason, durationHours }) }); });
  };
  const resolve = (id: string, status: 'resolved' | 'dismissed') => void run(async () => { await request(`/api/admin/reports/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ status }) }); });
  return <main className="admin-page"><header><div><p className="admin-eyebrow">PLANET · ADMIN</p><h1>운영 관리</h1><p>유저 조치와 신고 검토</p></div><a href="/">게임으로 돌아가기</a></header>
    {error && <p className="admin-alert" role="alert">{error}</p>}
    <section className="admin-section"><h2>신고 대기 <span>{reports.length}</span></h2>{reports.length === 0 ? <p className="admin-empty">검토할 신고가 없습니다.</p> : reports.map(report => <article className="admin-report" key={report.id}><div><strong>{report.targetName}</strong><span>신고자 {report.reporterUid.slice(0, 10)} · 대상 {report.targetUid.slice(0, 10)}</span><p>{report.reason}{report.details ? ` — ${report.details}` : ''}</p><small>{new Date(report.createdAt).toLocaleString()}</small></div><div className="admin-actions"><button disabled={busy} onClick={() => resolve(report.id, 'dismissed')}>기각</button><button className="danger" disabled={busy} onClick={() => resolve(report.id, 'resolved')}>처리 완료</button></div></article>)}</section>
    <section className="admin-section"><div className="admin-section-heading"><h2>유저 관리 <span>{users.length}</span></h2><input aria-label="유저 검색" placeholder="UID, 닉네임, 이메일 검색" value={query} onChange={e => setQuery(e.target.value)} /></div>{users.map(target => { const banned = Boolean(target.moderation?.banned); return <article className="admin-user" key={target.uid}><div><strong>{target.displayName || '이름 없음'}</strong><span>{target.email || target.uid}</span><small>{banned ? `차단 중 · ${target.moderation?.permanent ? '영구' : new Date(target.moderation?.expiresAt ?? 0).toLocaleString()} · ${target.moderation?.reason || ''}` : '정상'}</small></div>{banned ? <button disabled={busy} onClick={() => void run(async () => { await request(`/api/admin/users/${encodeURIComponent(target.uid)}/unban`, { method: 'POST' }); })}>차단 해제</button> : <button className="danger" disabled={busy || target.uid === user.uid} onClick={() => ban(target)}>차단</button>}</article>; })}</section>
    <section className="admin-section"><h2>관리자 조치 이력 <span>{logs.length}</span></h2>{logs.map((log, index) => <article className="admin-user" key={`${log.targetUid}-${log.createdAt}-${index}`}><div><strong>{log.action === 'ban' ? '유저 차단' : '차단 해제'}</strong><span>대상 {log.targetUid} · 관리자 {log.adminUid}</span><small>{log.reason || '사유 없음'} · {new Date(log.createdAt).toLocaleString()}</small></div></article>)}</section>
  </main>;
}
