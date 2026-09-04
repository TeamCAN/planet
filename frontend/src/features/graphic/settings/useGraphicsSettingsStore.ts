import { create } from 'zustand';
import { loadGraphicsPreset, saveGraphicsPreset } from './graphicsPresetStorage';
import { cloneGraphics, GRAPHICS_SNAPSHOTS, graphicsEqual } from './snapshots';
import { validateGraphicsSettings } from './validateGraphicsSettings';
import type { EffectiveGraphics, GraphicsPatch, GraphicsPresetId, GraphicsSnapshots, GraphicsValues } from './types';

interface AppliedGraphics { values: GraphicsValues; preset: GraphicsPresetId }
interface RuntimeReport { revision: number; effective: EffectiveGraphics | null }

interface GraphicsSettingsState {
  snapshots: GraphicsSnapshots;
  selectedPreset: GraphicsPresetId;
  draft: GraphicsValues;
  requested: GraphicsValues;
  requestedPreset: GraphicsPresetId;
  applied: AppliedGraphics | null;
  previousApplied: AppliedGraphics | null;
  revision: number;
  status: 'idle' | 'preparing' | 'recovering' | 'applied' | 'error';
  error: string;
  message: string;
  runtimes: Record<string, RuntimeReport>;
  selectPreset: (preset: GraphicsPresetId) => void;
  editDraft: (patch: GraphicsPatch) => void;
  applyDraft: () => void;
  undo: () => void;
  saveSlot: () => void;
  restoreSlot: () => void;
  replaceSnapshots: (snapshots: GraphicsSnapshots, message?: string) => void;
  setMessage: (message: string) => void;
  registerRuntime: (id: string) => () => void;
  reportRuntime: (id: string, revision: number, effective: EffectiveGraphics) => void;
  failApply: (revision: number, error: unknown) => void;
}

export function createGraphicsSettingsStore(initialPreset: GraphicsPresetId = 'high') {
  return create<GraphicsSettingsState>((set, get) => {
    function finishIfReady() {
      const state = get();
      const reports = Object.values(state.runtimes);
      if (!reports.length || reports.some((report) => report.revision !== state.revision)) return;
      if (state.status === 'error') return;
      const changed = state.applied && !graphicsEqual(state.applied.values, state.requested);
      set({
        previousApplied: changed && state.status !== 'recovering' ? state.applied : state.previousApplied,
        applied: { values: cloneGraphics(state.requested), preset: state.requestedPreset },
        status: state.status === 'recovering' ? 'error' : 'applied',
      });
    }

    function request(values: GraphicsValues, preset: GraphicsPresetId) {
      validateGraphicsSettings(values);
      set((state) => ({
        requested: cloneGraphics(values), requestedPreset: preset,
        revision: state.revision + 1, status: 'preparing', error: '',
      }));
    }

    return {
      snapshots: structuredClone(GRAPHICS_SNAPSHOTS), selectedPreset: initialPreset,
      draft: cloneGraphics(GRAPHICS_SNAPSHOTS[initialPreset].values),
      requested: cloneGraphics(GRAPHICS_SNAPSHOTS[initialPreset].values), requestedPreset: initialPreset,
      applied: null, previousApplied: null, revision: 0, status: 'idle', error: '', message: '', runtimes: {},
      selectPreset: (preset) => set((state) => ({
        selectedPreset: preset, draft: cloneGraphics(state.snapshots[preset].values),
      })),
      editDraft: (patch) => set((state) => {
        const draft: GraphicsValues = {
          resolution: { ...state.draft.resolution, ...patch.resolution },
          particles: { ...state.draft.particles, ...patch.particles },
          shadows: { ...state.draft.shadows, ...patch.shadows },
          postprocessing: { ...state.draft.postprocessing, ...patch.postprocessing },
          water: { ...state.draft.water, ...patch.water },
        };
        validateGraphicsSettings(draft);
        return { draft: cloneGraphics(draft) };
      }),
      applyDraft: () => request(get().draft, get().selectedPreset),
      undo: () => {
        const previous = get().previousApplied;
        if (!previous) return;
        set({ draft: cloneGraphics(previous.values), selectedPreset: previous.preset });
        request(previous.values, previous.preset);
      },
      saveSlot: () => {
        const state = get();
        if (state.status !== 'applied' || !state.applied || !graphicsEqual(state.draft, state.applied.values)) {
          throw new Error('변경 사항을 먼저 Apply한 후 저장 가능');
        }
        set({ snapshots: {
          ...state.snapshots,
          [state.selectedPreset]: { schemaVersion: 1, values: cloneGraphics(state.applied.values) },
        } });
      },
      restoreSlot: () => set((state) => ({
        snapshots: { ...state.snapshots, [state.selectedPreset]: structuredClone(GRAPHICS_SNAPSHOTS[state.selectedPreset]) },
        draft: cloneGraphics(GRAPHICS_SNAPSHOTS[state.selectedPreset].values),
      })),
      replaceSnapshots: (snapshots, message = '') => set({ snapshots: structuredClone(snapshots), message }),
      setMessage: (message) => set({ message }),
      registerRuntime: (id) => {
        set((state) => ({ runtimes: { ...state.runtimes, [id]: { revision: -1, effective: null } } }));
        return () => {
          const runtimes = { ...get().runtimes };
          delete runtimes[id];
          set({ runtimes });
          finishIfReady();
        };
      },
      reportRuntime: (id, revision, effective) => {
        const state = get();
        if (revision !== state.revision || !state.runtimes[id]) return;
        set({ runtimes: { ...state.runtimes, [id]: { revision, effective } } });
        finishIfReady();
      },
      failApply: (revision, error) => {
        const state = get();
        if (revision !== state.revision || state.status === 'error') return;
        const message = error instanceof Error ? error.message : String(error);
        if (state.status === 'recovering') {
          set({ status: 'error', error: `복구 실패: ${message}` });
          return;
        }
        const fallback = state.applied ?? { values: GRAPHICS_SNAPSHOTS.high.values, preset: 'high' as const };
        set({
          requested: cloneGraphics(fallback.values), requestedPreset: fallback.preset,
          revision: state.revision + 1, status: 'recovering', error: `적용 실패: ${message}`,
        });
      },
    };
  });
}

const browserStorage = typeof window === 'undefined' ? null : window.localStorage;

export const useGraphicsSettingsStore = createGraphicsSettingsStore(
  browserStorage ? loadGraphicsPreset(browserStorage) : 'high',
);

if (browserStorage) {
  useGraphicsSettingsStore.subscribe((state, previousState) => {
    if (state.applied !== previousState.applied && state.applied) {
      saveGraphicsPreset(browserStorage, state.applied.preset);
    }
  });
}
