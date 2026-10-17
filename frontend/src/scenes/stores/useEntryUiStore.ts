import { create } from "zustand";

export type AuthTab = "login" | "signup";

/**
 * Entry ↔ PlanetSelect 사이의 행성 확대/축소 전환 단계.
 * - idle: 전환 없음
 * - enterToSelect: Entry에서 입장 → 행성이 카메라로 확대되며 PlanetSelect로 연결
 * - selectToEnter: PlanetSelect의 Back → 행성이 뒤로 빨려들어가며 Entry로 연결
 */
export type TransitionPhase = "idle" | "enterToSelect" | "selectToEnter";
export type LobbyView = "entry" | "planetSelect";
export type LobbyPhase = "idle" | "movingToSelect" | "movingToEntry" | "launching";

/** 전환 연출 지속시간(ms). 씬 전환 타이밍과 행성 애니메이션이 이 값을 공유한다. */
export const TRANSITION_MS = {
  /** Entry 행성이 확대되며 PlanetSelect로 넘어가기까지 */
    enterToSelect: 1400,
  /** PlanetSelect 도착 후 행성이 자리로 안착하기까지 */
  selectArrive: 1500,
  /** Back: PlanetSelect 행성이 멀어지며 Entry로 넘어가기까지 */
  selectLeave: 1600,
  /** Selected planet accelerates toward the camera before game loading. */
  planetLaunch: 3400,
  /** Camera rises from the surface back to the planet-selection orbit. */
  planetReturn: 2400,
  /** First-entry showcase: centre, full turn, then settle back into Entry. */
  entryIntro: 3800,
  /** Entry 도착 후 행성이 배경 위치로 안착하기까지 */
  entryArrive: 0,
} as const;

interface EntryUiState {
  authTab: AuthTab;
  setAuthTab: (tab: AuthTab) => void;
  transition: TransitionPhase;
  /** 전환 시작 시각(performance.now()) */
  transitionStart: number;
  beginTransition: (phase: TransitionPhase) => void;
  resetTransition: () => void;
  view: LobbyView;
  phase: LobbyPhase;
  selectedPlanetIndex: number;
  /** 미리보기가 준비되지 않아 전환을 기다리는 행성 인덱스 */
  pendingPlanetIndex: number | null;
  resourcesReady: boolean;
  /** 현재 선택한 행성 미리보기가 준비되어 선택 화면을 공개할 수 있는지 */
  previewReady: boolean;
  /** 미리보기 GPU 준비를 마친 행성 인덱스 */
  preparedPreviews: number[];
  hasPreparedResources: boolean;
  setView: (view: LobbyView) => void;
  setPhase: (phase: LobbyPhase) => void;
  /** 준비된 행성이면 바로 선택하고, 아니면 준비가 끝날 때 선택되도록 예약한다 */
  requestPlanetIndex: (index: number) => void;
  markPreviewPrepared: (index: number) => void;
  setResourcesReady: (ready: boolean) => void;
  setPreviewReady: (ready: boolean) => void;
  resetResources: () => void;
}

/**
 * Entry 씬의 UI 상태(로그인/회원가입 탭, 씬 전환 연출)를 배경 행성 연출과 공유하기 위한 store.
 */
export const useEntryUiStore = create<EntryUiState>((set) => ({
  authTab: "login",
  setAuthTab: (authTab) => set({ authTab }),
  transition: "idle",
  transitionStart: 0,
  beginTransition: (transition) =>
    set({ transition, transitionStart: performance.now() }),
  resetTransition: () => set({ transition: "idle", transitionStart: 0 }),
  view: "entry",
  phase: "idle",
  selectedPlanetIndex: 0,
  pendingPlanetIndex: null,
  resourcesReady: false,
  previewReady: false,
  preparedPreviews: [],
  hasPreparedResources: false,
  resetResources: () => set({
    resourcesReady: false, previewReady: false, preparedPreviews: [], pendingPlanetIndex: null, hasPreparedResources: false,
  }),
  setPreviewReady: (previewReady) => set({ previewReady }),
  setView: (view) => set({ view }),
  setPhase: (phase) => set({ phase }),
  requestPlanetIndex: (index) => set((state) => (state.preparedPreviews.includes(index)
    ? { selectedPlanetIndex: index, pendingPlanetIndex: null }
    : { pendingPlanetIndex: index })),
  // 준비 완료와 예약된 전환 적용을 한 번에 처리해 둘 사이에 전환이 빠지지 않게 한다
  markPreviewPrepared: (index) => set((state) => state.preparedPreviews.includes(index) ? state : {
    preparedPreviews: [...state.preparedPreviews, index],
    ...(state.pendingPlanetIndex === index && { selectedPlanetIndex: index, pendingPlanetIndex: null }),
  }),
  setResourcesReady: (resourcesReady) => set((state) => ({
    resourcesReady,
    hasPreparedResources: state.hasPreparedResources || resourcesReady,
  })),
}));
