import { useCallback, useEffect, useRef, useState } from 'react';
import { useProgressionStore } from './useProgressionStore';
import { DEFAULT_MAX_RANK, pathRank, upgrades } from './catalog';
import type { UpgradeId } from './types';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { usePlayerDeathStore } from '@/features/player/death/stores/usePlayerDeathStore';
import { localEffects, shields } from './skillReactions';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';
import './progression.css';

const resultMessages: Record<string, string> = {
  STALE_STATE: '경험치가 갱신되었습니다. 다시 선택하세요.',
  STALE_OFFER: '이미 처리된 선택입니다.',
  INVALID_CHOICE: '현재 제시된 증강에서 선택하세요.',
  NOT_ALIVE: '생존 중일 때 선택할 수 있습니다.',
  NOT_READY: '보호막을 아직 사용할 수 없습니다.',
  RATE_LIMITED: '잠시 후 다시 시도하세요.',
};
// 새 증강이 뜬 직후의 숫자키는 무기 전환으로 남겨, 전환하려던 입력이나 연타로 증강이 잘못 골라지지 않게 한다.
const OFFER_ARM_DELAY_MS = 500;
const SYNC_AFTER_MS = 3000;

function rankLabel(id: UpgradeId, rank: number) {
  const maxRank = upgrades[id].maxRank ?? DEFAULT_MAX_RANK;
  if (maxRank === 1) return '';
  return rank >= maxRank ? 'MAX' : `${rank}/${maxRank}`;
}

export function ProgressionHud() {
  const { snapshot: s, awaiting, result, shieldReadyAt, blinkReadyAt, rocketJumpReadyAt } = useProgressionStore();
  const alive = usePlayerDeathStore(state => state.status === 'alive');
  const connected = useNetworkStore(state => state.connectionState === 'connected');
  const [now, setNow] = useState(() => performance.now());
  const offerId = s.offer?.offerId ?? null;
  const armedAt = useRef(0);
  const [armedOfferId, setArmedOfferId] = useState<string | null>(null);

  const activate = useCallback(() => {
    if (usePlayerDeathStore.getState().status !== 'alive'
      || useNetworkStore.getState().connectionState !== 'connected') return;
    useNetworkStore.getState().activateSkill?.();
  }, []);
  const select = useCallback((index: number) => {
    const { snapshot, awaiting: pending } = useProgressionStore.getState();
    const upgradeId = snapshot.offer?.options[index];
    if (!snapshot.offer || !upgradeId || pending || performance.now() < armedAt.current
      || usePlayerDeathStore.getState().status !== 'alive'
      || useNetworkStore.getState().connectionState !== 'connected') return false;
    useProgressionStore.setState({ awaiting: true, result: 'OK' });
    useNetworkStore.getState().selectProgression?.({ offerId: snapshot.offer.offerId, upgradeId, expectedRevision: snapshot.revision });
    return true;
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!offerId) return;
    armedAt.current = performance.now() + OFFER_ARM_DELAY_MS;
    const timer = window.setTimeout(() => setArmedOfferId(offerId), OFFER_ARM_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [offerId]);
  useEffect(() => {
    if (!awaiting) return;
    // 응답이 늦으면 서버 상태를 다시 받아 대기를 푼다.
    const timer = window.setTimeout(() => useNetworkStore.getState().syncProgression?.(), SYNC_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [awaiting]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.isComposing || !document.pointerLockElement) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(target.tagName))) return;
      if (event.code === 'KeyQ' && (useProgressionStore.getState().snapshot.upgradeRanks.SHIELD ?? 0) > 0) {
        event.preventDefault(); activate();
      }
      const index = ['Digit1', 'Digit2', 'Digit3'].indexOf(event.code);
      // 증강을 고른 숫자키는 무기 전환으로 이어지지 않게 여기서 멈춘다.
      if (index >= 0 && select(index)) { event.preventDefault(); event.stopImmediatePropagation(); }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [activate, select]);

  const cooldown = Math.max(0, Math.ceil((shieldReadyAt - now) / 1000));
  const blinkCooldown = Math.max(0, Math.ceil((blinkReadyAt - now) / 1000));
  const rocketJumpCooldown = Math.max(0, Math.ceil((rocketJumpReadyAt - now) / 1000));
  const localId = useNetworkStore.getState().playerId || 'local';
  const shield = shields.get(localId);
  const shieldActive = !!shield && shield.until > now && shield.hp > 0;
  const rushActive = now < localEffects.rushUntil && localEffects.rushStacks > 0;
  const flash = now < localEffects.flashUntil
    ? Math.min(1, (localEffects.flashUntil - now) / Math.max(1, Math.min(600, localEffects.flashUntil - localEffects.flashFrom))) : 0;
  const frosted = now < localEffects.frostUntil;
  const selectable = armedOfferId === offerId && !awaiting && alive && connected;
  const ownedUpgrades = (Object.entries(s.upgradeRanks) as [UpgradeId, number][])
    .filter(([, rank]) => rank > 0);
  return <>
    <section className={`progression-hud${isMobileBrowser() ? ' progression-hud--mobile' : ''}`} aria-label="레벨과 경험치">
      <div className="progression-hud__line"><strong>Lv. {s.level}</strong>
        <span>{s.experienceToNext === 0 ? 'MAX' : `${s.experience} / ${s.experienceToNext} EXP`}</span></div>
      <progress max={s.experienceToNext || 1} value={s.experienceToNext === 0 ? 1 : s.experience} aria-label="다음 레벨까지 경험치" />
      {ownedUpgrades.length > 0 && <div className="progression-build" aria-label="보유 증강">
        <div className="progression-build__heading">보유 증강 <small>{ownedUpgrades.length}</small></div>
        <div className="progression-build__list">
          {ownedUpgrades.map(([id, rank]) =>
            <span className={`progression-build__item${id.startsWith('MASTER_') ? ' progression-build__item--mastery' : ''}`} key={id} title={upgrades[id].describe(rank)}>
              <span className="progression-build__name">{upgrades[id].name}</span>
              {rankLabel(id, rank) && <b>{rankLabel(id, rank)}</b>}
            </span>)}
        </div>
      </div>}
      <div className="progression-hud__skills">
      {s.stats.blinkDistance > 0 && <span className="progression-hud__skill">
        {!isMobileBrowser() && <kbd>Shift×2</kbd>} 점멸 {blinkCooldown > 0 ? `${blinkCooldown}초` : '준비됨'}
      </span>}
      {pathRank(s, 'MASTER_RPG_JUMP') > 0 && <span className="progression-hud__skill">
        <kbd>Space×2</kbd> 로켓 점프 {rocketJumpCooldown > 0 ? `${rocketJumpCooldown}초` : '준비됨'}
      </span>}
      {!!s.upgradeRanks.SHIELD && <button onClick={activate} disabled={!alive || !connected || cooldown > 0 || shieldActive}>
        {!isMobileBrowser() && <kbd>Q</kbd>} 보호막 {shieldActive ? `${Math.ceil(shield.hp)} / ${shield.max}` : cooldown > 0 ? `${cooldown}초` : '준비됨'}
      </button>}
      {rushActive && <span className="progression-hud__skill progression-hud__rush">질주 ×{localEffects.rushStacks}</span>}
      </div>
    </section>
    {flash > 0 && <div className="screen-flash" style={{ opacity: flash }} aria-hidden="true" />}
    {frosted && <div className="screen-frost" aria-hidden="true" />}
    {s.offer && alive && <aside className="augment-offer" aria-label="증강 선택" key={s.offer.offerId}>
      <header><strong>증강 선택</strong>{s.pendingChoices > 1 && <span>×{s.pendingChoices}</span>}</header>
      {s.offer.options.map((id, index) => {
        const rank = s.upgradeRanks[id] ?? 0;
        const item = upgrades[id];
        // 종결 무기 전용 강화는 빨간 테두리로 구분한다.
        return <button className={`augment-card${id.startsWith('MASTER_') ? ' augment-card--mastery' : ''}`} key={id} onClick={() => select(index)} disabled={!selectable}>
          <kbd>{index + 1}</kbd>
          <span className="augment-card__body">
            <span className="augment-card__title"><b>{item.name}</b>
              <small>{id === 'HEAL' || item.maxRank === 1 ? item.category : rank === 0 ? '신규' : `Lv. ${rank} → ${rank + 1}`}</small></span>
            <span className="augment-card__text">{item.describe(rank + 1)}</span>
          </span>
        </button>;
      })}
      {(awaiting || resultMessages[result]) && <p role="status">{awaiting ? '적용 중…' : resultMessages[result]}</p>}
    </aside>}
  </>;
}
