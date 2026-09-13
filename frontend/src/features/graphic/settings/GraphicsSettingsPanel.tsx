import type { CSSProperties } from 'react';
import { graphicsEqual } from './snapshots';
import { useGraphicsSettingsStore } from './useGraphicsSettingsStore';
import type { GraphicsPresetId, GraphicsValues, ShadowMapSize } from './types';

const store = useGraphicsSettingsStore;
const PRESETS: Array<{ id: GraphicsPresetId; name: string; description: string }> = [
  { id: 'low', name: '가볍게', description: '성능 우선' },
  { id: 'medium', name: '균형 있게', description: '품질과 성능의 균형' },
  { id: 'high', name: '선명하게', description: '풍부한 렌더링 효과' },
];

function action(callback: () => void) {
  try {
    callback();
  } catch (error) {
    store.getState().setMessage(error instanceof Error ? error.message : String(error));
  }
}

export default function GraphicsSettingsPanel() {
  const state = store();
  const values = state.draft;
  const reports = Object.values(state.runtimes);
  const effective = (reports.find((report) => report.effective?.scope === 'game') ?? reports[0])?.effective;
  const draftName = graphicsEqual(values, state.snapshots[state.selectedPreset].values)
    ? state.selectedPreset
    : 'custom';
  const appliedName = state.applied
    ? graphicsEqual(state.applied.values, state.snapshots[state.applied.preset].values)
      ? state.applied.preset
      : 'custom'
    : '대기';
  const statusLabels = {
    idle: '대기', preparing: '적용 중', recovering: '복구 중', applied: '적용 완료', error: '오류',
  } as const;
  const edit = store.getState().editDraft;

  const setMapSize = (index: 0 | 1 | 2, value: ShadowMapSize) => {
    const mapSizes = [...store.getState().draft.shadows.mapSizes] as GraphicsValues['shadows']['mapSizes'];
    mapSizes[index] = value;
    edit({ shadows: { mapSizes } });
  };

  return (
    <section className="settings-page graphics-settings" aria-label="그래픽 설정">
      <div className="graphics-settings__preset">
        <div className="settings-section-heading"><h3>화면 품질</h3><span>PRESET</span></div>
        <div className="graphics-settings__preset-options" role="group" aria-label="화면 품질 프리셋">
          {PRESETS.map((preset) => (
            <button key={preset.id} type="button" aria-pressed={state.selectedPreset === preset.id}
              onClick={() => store.getState().selectPreset(preset.id)}>
              <span className="settings-eyebrow">{preset.id.toUpperCase()}</span>
              <strong>{preset.name}</strong><small>{preset.description}</small>
            </button>
          ))}
        </div>
      </div>

      <p className="graphics-settings__status">편집값: {draftName} · 적용값: {appliedName} · 상태: {statusLabels[state.status]}</p>

      <div className="graphics-settings__groups">
      <section className="graphics-settings__group" aria-labelledby="graphics-resolution-title">
        <h3 id="graphics-resolution-title">해상도</h3>
        <Field label="Render scale">
          <input type="range" min="0.5" max="1" step="0.05" value={values.resolution.renderScale}
            style={{ '--range-progress': `${(values.resolution.renderScale - 0.5) * 200}%` } as CSSProperties}
            onChange={(event) => edit({ resolution: { renderScale: event.target.valueAsNumber } })} />
          <output>{values.resolution.renderScale.toFixed(2)}</output>
        </Field>
        <Field label="Max DPR">
          <select value={values.resolution.maxDpr}
            onChange={(event) => edit({ resolution: { maxDpr: Number(event.target.value) } })}>
            <option value="1">1</option><option value="1.5">1.5</option><option value="2">2</option>
          </select>
        </Field>
      </section>

      <section className="graphics-settings__group" aria-labelledby="graphics-particles-title">
        <h3 id="graphics-particles-title">입자</h3>
        <Field label="입자 밀도">
          <input type="range" min="0.25" max="1" step="0.05" value={values.particles.density}
            onChange={(event) => edit({ particles: { density: event.target.valueAsNumber } })} />
          <output>{Math.round(values.particles.density * 100)}%</output>
        </Field>
      </section>

      <section className="graphics-settings__group" aria-labelledby="graphics-particles-title">
        <h3 id="graphics-particles-title">입자</h3>
        <Field label="입자 밀도">
          <input type="range" min="0.25" max="1" step="0.05" value={values.particles.density}
            onChange={(event) => edit({ particles: { density: event.target.valueAsNumber } })} />
          <output>{Math.round(values.particles.density * 100)}%</output>
        </Field>
      </section>

      <section className="graphics-settings__group" aria-labelledby="graphics-shadow-title">
        <h3 id="graphics-shadow-title">그림자</h3>
        <Field label="활성화"><input type="checkbox" checked={values.shadows.enabled}
          onChange={(event) => edit({ shadows: { enabled: event.target.checked } })} /></Field>
        {values.shadows.enabled && <>
          <Field label="Cascade">
            <select value={values.shadows.cascades}
              onChange={(event) => edit({ shadows: { cascades: Number(event.target.value) as 1 | 2 | 3 } })}>
              <option value="1">1</option><option value="2">2</option><option value="3">3</option>
            </select>
          </Field>
          {values.shadows.mapSizes.slice(0, values.shadows.cascades).map((size, index) => (
            <Field key={index} label={`Map size ${index}`}>
              <select value={size} onChange={(event) => setMapSize(index as 0 | 1 | 2, Number(event.target.value) as ShadowMapSize)}>
                <option value="512">512</option><option value="1024">1024</option>
                <option value="2048">2048</option><option value="4096">4096</option>
              </select>
            </Field>
          ))}
          <Field label="최대 거리"><input type="number" min="30" max="200" step="5"
            value={values.shadows.maxDistance}
            onChange={(event) => {
              if (Number.isFinite(event.target.valueAsNumber)) {
                edit({ shadows: { maxDistance: event.target.valueAsNumber } });
              }
            }} /></Field>
        </>}
      </section>

      <section className="graphics-settings__group" aria-labelledby="graphics-postprocessing-title">
        <h3 id="graphics-postprocessing-title">후처리</h3>
        <Field label="활성화"><input type="checkbox" checked={values.postprocessing.enabled}
          onChange={(event) => edit({ postprocessing: { enabled: event.target.checked } })} /></Field>
        {values.postprocessing.enabled && <>
          <Field label="DOF"><input type="checkbox" checked={values.postprocessing.dofEnabled}
            onChange={(event) => edit({ postprocessing: { dofEnabled: event.target.checked } })} /></Field>
          <Field label="대시 방사형 블러"><input type="checkbox" checked={values.postprocessing.radialBlurEnabled}
            onChange={(event) => edit({ postprocessing: { radialBlurEnabled: event.target.checked } })} /></Field>
          <Field label="대시 속도선"><input type="checkbox" checked={values.postprocessing.speedLinesEnabled}
            onChange={(event) => edit({ postprocessing: { speedLinesEnabled: event.target.checked } })} /></Field>
        </>}
      </section>

      <section className="graphics-settings__group" aria-labelledby="graphics-water-title">
        <h3 id="graphics-water-title">물</h3>
        <Field label="Depth 활성화"><input type="checkbox" checked={values.water.depthEnabled}
          onChange={(event) => edit({ water: { depthEnabled: event.target.checked } })} /></Field>
        {values.water.depthEnabled && <Field label="Depth scale">
          <select value={values.water.depthScale}
            onChange={(event) => edit({ water: { depthScale: Number(event.target.value) } })}>
            <option value="0.25">0.25</option><option value="0.5">0.5</option>
            <option value="0.75">0.75</option><option value="1">1</option>
          </select>
        </Field>}
      </section>

      <details className="graphics-settings__group graphics-settings__group--runtime">
        <summary>실제 적용값 자세히 보기</summary>
        <p>Backend: {effective?.backend ?? '대기'}</p>
        <p>DPR: {effective?.dpr.toFixed(2) ?? '대기'}</p>
        <p>입자 밀도: {effective ? `${Math.round(effective.values.particles.density * 100)}%` : '대기'}</p>
        <p>그림자: {effective?.values.shadows.enabled
          ? `${effective.values.shadows.cascades} / ${effective.values.shadows.mapSizes.slice(0, effective.values.shadows.cascades).join(', ')}`
          : 'OFF'}</p>
        <p>물 depth: {effective?.values.water.depthEnabled ? effective.waterSize.join(' × ') : 'OFF'}</p>
        <p>제한: {effective?.reasons.join(' / ') || '없음'}</p>
      </details>
      </div>

      <div className="graphics-settings__actions">
        <button type="button" onClick={() => action(() => store.getState().applyDraft())}>적용</button>
        <button type="button" onClick={() => action(() => store.getState().undo())}>이전 적용값</button>
      </div>
      {(state.error || state.message) && <p role="status">{[state.error, state.message].filter(Boolean).join(' / ')}</p>}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label><span>{label}</span>{children}</label>;
}
