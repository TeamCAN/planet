import { graphicsEqual } from './snapshots';
import { useGraphicsSettingsStore } from './useGraphicsSettingsStore';
import type { GraphicsPresetId, GraphicsValues, ShadowMapSize } from './types';

const store = useGraphicsSettingsStore;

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
    <section aria-label="그래픽 설정">
      <Field label="프리셋">
        <select
          value={state.selectedPreset}
          onChange={(event) => store.getState().selectPreset(event.target.value as GraphicsPresetId)}
        >
          <option value="low">low</option>
          <option value="medium">medium</option>
          <option value="high">high</option>
        </select>
      </Field>

      <p>편집값: {draftName} / 적용값: {appliedName} / 상태: {statusLabels[state.status]}</p>

      <details>
        <summary>해상도</summary>
        <Field label="Render scale">
          <input type="range" min="0.5" max="1" step="0.05" value={values.resolution.renderScale}
            onChange={(event) => edit({ resolution: { renderScale: event.target.valueAsNumber } })} />
          <output>{values.resolution.renderScale.toFixed(2)}</output>
        </Field>
        <Field label="Max DPR">
          <select value={values.resolution.maxDpr}
            onChange={(event) => edit({ resolution: { maxDpr: Number(event.target.value) } })}>
            <option value="1">1</option><option value="1.5">1.5</option><option value="2">2</option>
          </select>
        </Field>
      </details>

      <details>
        <summary>입자</summary>
        <Field label="입자 밀도">
          <input type="range" min="0.25" max="1" step="0.05" value={values.particles.density}
            onChange={(event) => edit({ particles: { density: event.target.valueAsNumber } })} />
          <output>{Math.round(values.particles.density * 100)}%</output>
        </Field>
      </details>

      <details>
        <summary>그림자</summary>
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
      </details>

      <details>
        <summary>후처리</summary>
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
      </details>

      <details>
        <summary>물</summary>
        <Field label="Depth 활성화"><input type="checkbox" checked={values.water.depthEnabled}
          onChange={(event) => edit({ water: { depthEnabled: event.target.checked } })} /></Field>
        {values.water.depthEnabled && <Field label="Depth scale">
          <select value={values.water.depthScale}
            onChange={(event) => edit({ water: { depthScale: Number(event.target.value) } })}>
            <option value="0.25">0.25</option><option value="0.5">0.5</option>
            <option value="0.75">0.75</option><option value="1">1</option>
          </select>
        </Field>}
      </details>

      <details>
        <summary>실제 적용값</summary>
        <p>Backend: {effective?.backend ?? '대기'}</p>
        <p>DPR: {effective?.dpr.toFixed(2) ?? '대기'}</p>
        <p>입자 밀도: {effective ? `${Math.round(effective.values.particles.density * 100)}%` : '대기'}</p>
        <p>그림자: {effective?.values.shadows.enabled
          ? `${effective.values.shadows.cascades} / ${effective.values.shadows.mapSizes.slice(0, effective.values.shadows.cascades).join(', ')}`
          : 'OFF'}</p>
        <p>물 depth: {effective?.values.water.depthEnabled ? effective.waterSize.join(' × ') : 'OFF'}</p>
        <p>제한: {effective?.reasons.join(' / ') || '없음'}</p>
      </details>

      <div>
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
