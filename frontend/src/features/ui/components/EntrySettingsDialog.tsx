import { useLayoutEffect, useRef, useState } from 'react';
import ScreenSettingsPanel from './ScreenSettingsPanel';
import AudioSettingsPanel from './AudioSettingsPanel';
import ControlsSettingsPanel from './ControlsSettingsPanel';
import { activateModalFocus } from '@/features/ui/modalFocus';
import '@/features/ui/styles/escape-menu.css';

type Tab = 'graphics' | 'audio' | 'controls';
const titles: Record<Tab, string> = { graphics: '화면', audio: '소리', controls: '조작' };

export default function EntrySettingsDialog({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('graphics');
  const dialogRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (dialogRef.current) return activateModalFocus(dialogRef.current, { onEscape: onClose });
  }, [onClose]);

  return (
    <div ref={dialogRef} tabIndex={-1} className="escape-menu entry-settings" role="dialog"
      aria-modal="true" aria-label="설정" onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}>
      <div className="escape-menu__panel">
        <aside className="escape-menu__sidebar">
          <div className="escape-menu__brand">
            <img className="escape-menu__brand-logo" src="/assets/brand/planet-logo.svg" alt="" aria-hidden="true" />
            <strong>PLANET</strong>
          </div>
          <nav role="tablist" aria-label="설정 탭">
            {(Object.keys(titles) as Tab[]).map(key => <button key={key} type="button" role="tab"
              aria-selected={tab === key} onClick={() => setTab(key)}>{titles[key]}</button>)}
          </nav>
          <button className="escape-menu__close" type="button" onClick={onClose} aria-label="설정 닫기">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </aside>
        <main className="escape-menu__content">
          <header className="escape-menu__header"><h2>{titles[tab]}</h2></header>
          <div className="escape-menu__body" role="tabpanel">
            {tab === 'graphics' && <ScreenSettingsPanel />}
            {tab === 'audio' && <AudioSettingsPanel />}
            {tab === 'controls' && <ControlsSettingsPanel />}
          </div>
        </main>
      </div>
    </div>
  );
}
