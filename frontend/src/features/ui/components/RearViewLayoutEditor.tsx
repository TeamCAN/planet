import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createDefaultRearViewSettings } from '@/features/accounts/settings/constants';
import { useSettingsStore } from '@/features/accounts/settings/stores/useSettingsStore';
import type { RearViewSettings } from '@/features/accounts/settings/types';
import { getRearViewRect } from '@/features/camera/rearView/rearViewLayout';
import { useRearViewViewport } from '@/features/camera/rearView/useRearViewViewport';
import '@/features/ui/styles/rear-view-settings.css';

export default function RearViewLayoutEditor({ onClose }: { onClose: () => void }) {
  const [draft, setDraft] = useState(() => structuredClone(useSettingsStore.getState().settings.hud.rearView));
  const { width, height, insets } = useRearViewViewport();
  const rect = getRearViewRect(width, height, 1, draft, insets);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLButtonElement>('.rear-view-layout-editor__mirror')?.focus();
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Tab') {
        const controls = [...dialog.current!.querySelectorAll<HTMLElement>('button,select')];
        const next = event.shiftKey ? controls.at(-1)! : controls[0];
        if (document.activeElement === (event.shiftKey ? controls[0] : controls.at(-1))) { event.preventDefault(); next.focus(); }
      }
      if (event.code !== 'Escape') return;
      event.preventDefault(); event.stopImmediatePropagation(); onClose();
    };
    window.addEventListener('keydown', escape, true);
    return () => { window.removeEventListener('keydown', escape, true); if (previousFocus?.isConnected) previousFocus.focus(); };
  }, [onClose]);
  const move = (x: number, y: number) => setDraft(current => ({ ...current,
    customPosition: { x: Math.max(0, Math.min(1, x / width)), y: Math.max(0, Math.min(1, y / height)) },
  }));
  const save = () => {
    const customPosition = draft.customPosition ? { x: (rect.left + rect.width / 2) / width, y: (rect.top + rect.height / 2) / height } : null;
    useSettingsStore.getState().updateSettings({ hud: { rearView: { ...draft, customPosition } } });
    onClose();
  };
  return createPortal(<div ref={dialog} className="rear-view-layout-editor" role="dialog" aria-modal="true" aria-label="백미러 배치 편집"
    onPointerMove={event => {
      if (drag.current?.id === event.pointerId) move(event.clientX - drag.current.x, event.clientY - drag.current.y);
    }}
    onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
    <div className="rear-view-layout-editor__stage">
      <span className="rear-view-layout-editor__compass" aria-hidden="true">N · E · S</span>
      <span className="rear-view-layout-editor__crosshair" aria-hidden="true">+</span>
      <button type="button" className="rear-view-layout-editor__mirror" aria-label="백미러 이동"
        style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
        onPointerDown={event => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { id: event.pointerId, x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
        }}
        onLostPointerCapture={() => { drag.current = null; }}
        onKeyDown={event => {
          const offsets: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
          const offset = offsets[event.key]; if (!offset) return;
          event.preventDefault(); const step = event.shiftKey ? 16 : 4;
          move(rect.left + rect.width / 2 + offset[0] * step, rect.top + rect.height / 2 + offset[1] * step);
        }}>후방<span>드래그하여 이동</span></button>
    </div>
    <div className="rear-view-layout-editor__toolbar">
      <div><strong>백미러 배치</strong><p>드래그 또는 방향키로 이동하세요. 저장하면 게임에 반영됩니다.</p></div>
      <label>크기 <select aria-label="편집 백미러 크기" value={draft.size}
        onChange={event => setDraft(current => ({ ...current, size: event.target.value as RearViewSettings['size'] }))}>
        <option value="small">작게</option><option value="medium">보통</option><option value="large">크게</option>
      </select></label>
      <button type="button" onClick={() => setDraft(current => ({ ...createDefaultRearViewSettings(), enabled: current.enabled, customPosition: null }))}>기본 배치</button>
      <button type="button" onClick={onClose}>취소</button>
      <button type="button" className="rear-view-layout-editor__save" onClick={save}>저장</button>
    </div>
  </div>, document.body);
}
