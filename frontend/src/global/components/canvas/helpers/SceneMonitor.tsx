import { Html } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { TimestampQuery, type WebGPURenderer } from 'three/webgpu';
import {
  readRendererCapabilities,
  setRendererTimestampTracking,
  type RendererCapabilities,
} from '@/features/graphic/renderer/rendererCapabilities';
import { graphicsPerformanceCounters } from '@/features/graphic/renderer/graphicsPerformanceCounters';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { beginCpuFrame, finishCpuFrame, readCpuGauge, readCpuProfileCapture, recordCpuTask, setCpuFrameProfilerActive, takeCpuCounterTotals, takeCpuSectionStats, type CpuSectionStats } from '@/global/utils/cpuFrameProfiler';
import { recordCpuSection } from '@/global/utils/cpuFrameProfiler';
import { installRendererCpuProfiler } from '@/global/utils/rendererCpuProfiler';
import { observeBrowserCpu } from '@/global/utils/browserCpuObserver';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { useEnemyBalanceStore } from '@/features/enemy/stores/useEnemyBalanceStore';
import { useGraphicsSettingsStore } from '@/features/graphic/settings/useGraphicsSettingsStore';

const UPDATE_INTERVAL_MS = 500;
const GPU_RESOLVE_INTERVAL_MS = 100;

interface Stats {
  readonly fps: number;
  readonly frameDeltaMs: number;
  readonly frameTimeRatio: number;
  readonly cpuAverageMs: number;
  readonly cpuP95Ms: number;
  readonly cpuP50Ms: number;
  readonly cpuP99Ms: number;
  readonly cpuMaxMs: number;
  readonly cpuSections: Readonly<Record<string, number>>;
  readonly cpuSectionP95: Readonly<Record<string, number>>;
  readonly cpuCalls: Readonly<Record<string, CpuSectionStats>>;
  readonly cpuCounters: Readonly<Record<string, number>>;
  readonly colliderCandidates: number;
  readonly gpuRenderMs: number | null;
  readonly gpuComputeMs: number | null;
  readonly renderPasses: number;
  readonly drawCalls: number;
  readonly computeCalls: number;
  readonly triangles: number;
  readonly geometries: number;
  readonly textures: number;
  readonly textureUploadBytesPerSecond: number;
  readonly textureUploads: number;
  readonly bufferUploadBytesPerSecond: number;
  readonly bufferUploads: number;
  readonly computeDispatches: number;
}

interface GpuTimings {
  readonly renderMs: number | null;
  readonly computeMs: number | null;
}

const INITIAL_STATS: Stats = {
  fps: 0,
  frameDeltaMs: 0,
  frameTimeRatio: 0,
  cpuAverageMs: 0,
  cpuP95Ms: 0,
  cpuP50Ms: 0,
  cpuP99Ms: 0,
  cpuMaxMs: 0,
  cpuSections: {},
  cpuSectionP95: {},
  cpuCalls: {},
  cpuCounters: {},
  colliderCandidates: 0,
  gpuRenderMs: null,
  gpuComputeMs: null,
  renderPasses: 0,
  drawCalls: 0,
  computeCalls: 0,
  triangles: 0,
  geometries: 0,
  textures: 0,
  textureUploadBytesPerSecond: 0,
  textureUploads: 0,
  bufferUploadBytesPerSecond: 0,
  bufferUploads: 0,
  computeDispatches: 0,
};

export default function SceneMonitor() {
  const shaderStatus = useLoadingStore((state) => state.shaderStatus);
  const preparationLabel = useLoadingStore((state) => state.gpuPreparationLabel);
  const sceneProgress = useLoadingStore((state) => state.sceneProgress);
  const playerSpawnStatus = useLoadingStore((state) => state.playerSpawnStatus);
  const { gl, scene, size, get } = useThree();
  const renderer = gl as unknown as WebGPURenderer;
  const [capabilities] = useState<RendererCapabilities>(
    () => readRendererCapabilities(renderer),
  );
  const [stats, setStats] = useState<Stats>(INITIAL_STATS);
  const frameStartRef = useRef(0);
  const priorityZeroStartRef = useRef(0);
  const priorityZeroEndRef = useRef(0);
  const cpuSamplesRef = useRef<number[]>([]);
  const frameCountRef = useRef(0);
  const frameDeltaRef = useRef(0);
  const lastUpdateRef = useRef(0);
  const gpuResolvePendingRef = useRef(false);
  const lastGpuResolveRef = useRef(0);
  const latestGpuTimingsRef = useRef<GpuTimings>({ renderMs: null, computeMs: null });
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    lastUpdateRef.current = performance.now();
    lastGpuResolveRef.current = performance.now();
    graphicsPerformanceCounters.reset();
    setCpuFrameProfilerActive(true);
    const disconnectObserver = observeBrowserCpu();
    const uninstallRendererProfiler = installRendererCpuProfiler(renderer, scene, () => get().camera);
    if (capabilities.timestampQuery) setRendererTimestampTracking(renderer, true);

    return () => {
      mountedRef.current = false;
      setCpuFrameProfilerActive(false);
      disconnectObserver();
      uninstallRendererProfiler();
      if (capabilities.timestampQuery) setRendererTimestampTracking(renderer, false);
    };
  }, [capabilities.timestampQuery, renderer, scene, get]);

  // 모든 프레임 callback보다 먼저 CPU 측정 시작
  useFrame((_, delta) => {
    beginCpuFrame();
    frameStartRef.current = performance.now();
    frameDeltaRef.current += delta;
  }, -1000);

  useFrame(() => {
    const now = performance.now();
    recordCpuSection('Before priority 0', now - frameStartRef.current);
    priorityZeroStartRef.current = now;
  }, -0.01);

  useFrame(() => {
    const now = performance.now();
    recordCpuSection('Priority 0 callbacks', now - priorityZeroStartRef.current);
    priorityZeroEndRef.current = now;
  }, 0.01);

  useFrame(() => {
    recordCpuSection('After priority 0', performance.now() - priorityZeroEndRef.current);
  }, 0.99);

  // 후처리 렌더까지 완료된 시점에서 CPU 측정 종료
  useFrame(() => {
    if (frameStartRef.current <= 0) return;
    cpuSamplesRef.current.push(performance.now() - frameStartRef.current);
    finishCpuFrame();
    frameCountRef.current += 1;

    const now = performance.now();
    if (
      capabilities.timestampQuery
      && !gpuResolvePendingRef.current
      && now - lastGpuResolveRef.current >= GPU_RESOLVE_INTERVAL_MS
    ) {
      lastGpuResolveRef.current = now;
      gpuResolvePendingRef.current = true;
      void resolveGpuTimings(renderer)
        .then((timings) => {
          if (mountedRef.current) latestGpuTimingsRef.current = timings;
        })
        .finally(() => {
          gpuResolvePendingRef.current = false;
        });
    }

    const elapsed = now - lastUpdateRef.current;
    if (elapsed < UPDATE_INTERVAL_MS) return;

    const cpuSamples = cpuSamplesRef.current;
    const sortedCpuSamples = [...cpuSamples].sort((a, b) => a - b);
    const cpuAverageMs = cpuSamples.length > 0
      ? cpuSamples.reduce((sum, sample) => sum + sample, 0) / cpuSamples.length
      : 0;
    const p95Index = Math.max(0, Math.ceil(sortedCpuSamples.length * 0.95) - 1);
    const counters = graphicsPerformanceCounters.takeSnapshot();
    const sectionStats = takeCpuSectionStats();
    const cpuSections = Object.fromEntries(
      [...sectionStats].map(([name, section]) => [name, section.total / frameCountRef.current]),
    );
    const cpuSectionP95 = Object.fromEntries(
      [...sectionStats].map(([name, section]) => [name, section.p95]),
    );
    const cpuCounters = Object.fromEntries(
      [...takeCpuCounterTotals()].map(([name, total]) => [name, total / frameCountRef.current]),
    );
    const gpuTimings = latestGpuTimingsRef.current;

    setStats({
      fps: (frameCountRef.current * 1000) / elapsed,
      frameDeltaMs: (frameDeltaRef.current * 1000) / frameCountRef.current,
      // 정상 프레임에서 1에 가까운 값으로 공유 시계의 시간 누락 감지
      frameTimeRatio: (frameDeltaRef.current * 1000) / elapsed,
      cpuAverageMs,
      cpuP95Ms: sortedCpuSamples[p95Index] ?? 0,
      cpuP50Ms: sortedCpuSamples[Math.max(0, Math.ceil(sortedCpuSamples.length * 0.5) - 1)] ?? 0,
      cpuP99Ms: sortedCpuSamples[Math.max(0, Math.ceil(sortedCpuSamples.length * 0.99) - 1)] ?? 0,
      cpuMaxMs: sortedCpuSamples.at(-1) ?? 0,
      cpuSections,
      cpuSectionP95,
      cpuCalls: Object.fromEntries(sectionStats),
      cpuCounters,
      colliderCandidates: readCpuGauge('colliderCandidates'),
      gpuRenderMs: gpuTimings.renderMs,
      gpuComputeMs: gpuTimings.computeMs,
      renderPasses: renderer.info.render.frameCalls,
      drawCalls: renderer.info.render.drawCalls,
      computeCalls: renderer.info.compute.frameCalls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      textureUploadBytesPerSecond: counters.textureUploadBytes * 1000 / elapsed,
      textureUploads: counters.textureUploads,
      bufferUploadBytesPerSecond: counters.bufferUploadBytes * 1000 / elapsed,
      bufferUploads: counters.bufferUploads,
      computeDispatches: counters.computeDispatches,
    });

    cpuSamplesRef.current = [];
    frameCountRef.current = 0;
    frameDeltaRef.current = 0;
    lastUpdateRef.current = now;
    recordCpuTask('Scene monitor aggregation', now, performance.now() - now);

  }, 1000);

  const exportCapture = () => {
    const graphics = useGraphicsSettingsStore.getState();
    const capture = readCpuProfileCapture({
      userAgent: navigator.userAgent,
      backend: capabilities.backend,
      viewport: { width: size.width, height: size.height, dpr: renderer.getPixelRatio() },
      scene: useSceneStore.getState().currentScene,
      graphics: { applied: graphics.applied, requested: graphics.requested, status: graphics.status, runtimes: graphics.runtimes },
      enemyBalance: useEnemyBalanceStore.getState().enemy,
      latestMonitorStats: stats,
      monitorEnabled: true,
    });
    const url = URL.createObjectURL(new Blob([JSON.stringify(capture)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `runtime-cpu-${Date.now()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const fpsColor = stats.fps >= 55
    ? '#4ade80'
    : stats.fps >= 30
      ? '#facc15'
      : '#f87171';

  return (
    <Html
      calculatePosition={() => [12, 12]}
      style={{ pointerEvents: 'none', userSelect: 'none' }}
    >
      <div style={panelStyle}>
        <div style={headerStyle}>
          <span>Scene Monitor</span>
          <span style={{ color: '#cbd5e1' }}>{capabilities.backend.toUpperCase()}</span>
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: fpsColor,
              boxShadow: `0 0 6px ${fpsColor}`,
            }}
          />
        </div>

        <Section title="Frame">
          <Row label="FPS" value={stats.fps.toFixed(0)} valueColor={fpsColor} />
          <Row label="CPU avg" value={`${stats.cpuAverageMs.toFixed(2)} ms`} />
          <Row label="CPU P95" value={`${stats.cpuP95Ms.toFixed(2)} ms`} />
          <Row label="GPU render" value={formatTiming(stats.gpuRenderMs)} />
          <Row label="Draw calls" value={stats.drawCalls.toLocaleString()} />
        </Section>
        <button type="button" onClick={exportCapture} style={{ marginBottom: 8 }}>
          최근 60초 CPU JSON 저장
        </button>

        <details style={detailsStyle}>
          <summary style={detailsSummaryStyle}>상세 계측</summary>
          <div style={{ ...detailsContentStyle, maxHeight: Math.max(100, size.height - 195) }}>
        <Section title="Frame details">
          <div style={{ color: '#94a3b8' }}>R3F 동기 CPU · GPU 완료 및 별도 작업 제외</div>
          <Row label="CPU P50 / P99 / max" value={`${stats.cpuP50Ms.toFixed(2)} / ${stats.cpuP99Ms.toFixed(2)} / ${stats.cpuMaxMs.toFixed(2)} ms`} />
          <Row label="Preparation" value={`${shaderStatus}: ${preparationLabel}`} />
          <Row label="Scene / spawn" value={`${sceneProgress}% / ${playerSpawnStatus}`} />
          <Row label="R3F delta" value={`${stats.frameDeltaMs.toFixed(2)} ms`} />
          <Row label="Delta / real time" value={`${stats.frameTimeRatio.toFixed(2)}x`} />
          <Row label="Render + post CPU" value={formatTiming(stats.cpuSections['Render + post'] ?? null)} />
          <Row label="Main view ms/draws" value={`${formatTiming(stats.cpuSections['Main view render'] ?? null)} / ${formatCount(stats.cpuCounters['Main view render draws'])}`} />
          <Row label="Main view P95" value={formatTiming(stats.cpuSectionP95['Main view render'] ?? null)} />
          <Row label="Shadow/aux render" value={formatTiming(stats.cpuSections['Shadow/aux render'] ?? null)} />
          <Row label="Rear view total" value={formatTiming(stats.cpuSections['Rear view total'] ?? null)} />
          <Row label="Rear view render" value={formatTiming(stats.cpuSections['Rear view render'] ?? null)} />
          <Row label="Shadow P95" value={formatTiming(stats.cpuSectionP95['Shadow/aux render'] ?? null)} />
          <Row label="Shadow 0 ms/draws" value={`${formatTiming(stats.cpuSections['planet-csm-shadow-0'] ?? null)} / ${formatCount(stats.cpuCounters['planet-csm-shadow-0 draws'])}`} />
          <Row label="Shadow 1 ms/draws" value={`${formatTiming(stats.cpuSections['planet-csm-shadow-1'] ?? null)} / ${formatCount(stats.cpuCounters['planet-csm-shadow-1 draws'])}`} />
          <Row label="Shadow 2 ms/draws" value={`${formatTiming(stats.cpuSections['planet-csm-shadow-2'] ?? null)} / ${formatCount(stats.cpuCounters['planet-csm-shadow-2 draws'])}`} />
          <Row label="Celestial render" value={formatTiming(stats.cpuSections['Celestial render'] ?? null)} />
          <Row label="Water depth render" value={formatTiming(stats.cpuSections['Water depth render'] ?? null)} />
          <Row label="Output quad render" value={formatTiming(stats.cpuSections['Output quad render'] ?? null)} />
          <Row label="Other render call" value={formatTiming(stats.cpuSections['Other render call'] ?? null)} />
          <Row label="Render setup" value={formatTiming(stats.cpuSections['Render setup'] ?? null)} />
          <Row label="Physics step hooks only" value={formatTiming(stats.cpuSections['Physics step window'] ?? null)} />
          <Row label="Network apply" value={formatTiming(stats.cpuSections['Network apply'] ?? null)} />
          <Row label="Collider stream" value={formatTiming(stats.cpuSections['Collider stream'] ?? null)} />
          <Row label="Planet culling" value={formatTiming(stats.cpuSections['Planet culling'] ?? null)} />
          <Row label="Other frame CPU" value={formatTiming(Math.max(0,
            stats.cpuAverageMs
              - (stats.cpuSections['Render + post'] ?? 0)
              - (stats.cpuSections['Physics total'] ?? 0)
              - (stats.cpuSections['Rear view total'] ?? 0)
              - (stats.cpuSections['Collider stream'] ?? 0)
              - (stats.cpuSections['Planet culling'] ?? 0),
          ))} />
          <Row label="GPU compute" value={formatTiming(stats.gpuComputeMs)} />
        </Section>

        <Section title="Frame callback phases">
          <Row label="Before priority 0" value={formatTiming(stats.cpuSections['Before priority 0'] ?? null)} />
          <Row label="Priority 0 callbacks" value={formatTiming(stats.cpuSections['Priority 0 callbacks'] ?? null)} />
          <Row label="After priority 0" value={formatTiming(stats.cpuSections['After priority 0'] ?? null)} />
        </Section>

        <Section title="Calls: count / P95 / max">
          <div style={{ color: '#94a3b8' }}>최근 0.5초의 실행 호출 기준 · 구간 간 중첩 있음</div>
          {Object.entries(stats.cpuCalls)
            .filter(([name]) => !name.endsWith(' inclusive'))
            .sort((a, b) => b[1].callMax - a[1].callMax)
            .slice(0, 12)
            .map(([name, section]) => (
              <Row key={name} label={name} value={`${section.calls} / ${section.callP95.toFixed(2)} / ${section.callMax.toFixed(2)} ms`} />
            ))}
        </Section>

        <Section title="Gameplay CPU">
          <Row label="Snowball radius" value={readCpuGauge('snowballRadius').toFixed(2)} />
          <Row label="Dashing frames" value={`${((stats.cpuCounters['Dashing frames'] ?? 0) * 100).toFixed(0)}%`} />
          <Row label="Player movement" value={formatTiming(stats.cpuSections['Player movement'] ?? null)} />
          <Row label="Snowball gameplay" value={formatTiming(stats.cpuSections['Snowball gameplay'] ?? null)} />
          <Row label="Ground probe / P95" value={`${formatTiming(stats.cpuSections['Snowball ground probe'] ?? null)} / ${formatTiming(stats.cpuSectionP95['Snowball ground probe'] ?? null)}`} />
          <Row label="Ground colliders" value={formatCount(stats.cpuCounters['Ground probe colliders'])} />
          <Row label="Rig casts / hits" value={`${formatCount(stats.cpuCounters['Rig casts'])} / ${formatCount(stats.cpuCounters['Rig hits'])}`} />
          <Row label="Rig cast CPU" value={formatTiming(stats.cpuSections['Rig shape casts'] ?? null)} />
          <Row label="Snowball overlap" value={formatTiming(stats.cpuSections['Snowball overlap'] ?? null)} />
          <Row label="Obstacle contact" value={`${((stats.cpuCounters['Obstacle contact frames'] ?? 0) * 100).toFixed(0)}%`} />
          <Row label="Skid marks / P95" value={`${formatTiming(stats.cpuSections['Skid marks'] ?? null)} / ${formatTiming(stats.cpuSectionP95['Skid marks'] ?? null)}`} />
          <Row label="Skid segments" value={readCpuGauge('skidTrailSegments').toLocaleString()} />
          <Row label="Skid steps" value={formatCount(stats.cpuCounters['Skid mark steps'])} />
          <Row label="Skid terrain samples" value={`${formatCount(stats.cpuCounters['Skid terrain sample count'])} / ${formatTiming(stats.cpuSections['Skid terrain samples'] ?? null)}`} />
          <Row label="Skid index / P95" value={`${formatTiming(stats.cpuSections['Skid index rebuild'] ?? null)} / ${formatTiming(stats.cpuSectionP95['Skid index rebuild'] ?? null)}`} />
          <Row label="Snow depth update" value={formatTiming(stats.cpuSections['Snow depth update'] ?? null)} />
          <Row label="Snow depth stamps" value={`${formatCount(stats.cpuCounters['Snow depth stamps'])} / ${formatTiming(stats.cpuSections['Snow depth stamp'] ?? null)}`} />
          <Row label="Snow stamp P95" value={formatTiming(stats.cpuSectionP95['Snow depth stamp'] ?? null)} />
          <Row label="Snow shell LOD / P95" value={`${formatTiming(stats.cpuSections['Snow shell LOD'] ?? null)} / ${formatTiming(stats.cpuSectionP95['Snow shell LOD'] ?? null)}`} />
          <Row label="Planet culling tick" value={formatTiming(stats.cpuSections['Planet culling tick'] ?? null)} />
          <Row label="Terrain tiles / P95" value={`${formatTiming(stats.cpuSections['Terrain collider tiles'] ?? null)} / ${formatTiming(stats.cpuSectionP95['Terrain collider tiles'] ?? null)}`} />
          <Row label="Item field" value={formatTiming(stats.cpuSections['Item field'] ?? null)} />
          <Row label="Biome raycast / P95" value={`${formatTiming(stats.cpuSections['Biome terrain raycast'] ?? null)} / ${formatTiming(stats.cpuSectionP95['Biome terrain raycast'] ?? null)}`} />
        </Section>

        <Section title="Renderer">
          <Row label="Render passes" value={stats.renderPasses.toLocaleString()} />
          <Row label="Draw calls" value={stats.drawCalls.toLocaleString()} />
          <Row label="Snow shell draws" value={formatCount(stats.cpuCounters['Snow shell draws'])} />
          <Row label="Snow faces merged" value={readCpuGauge('snowBatchedFaces').toLocaleString()} />
          <Row label="Compute calls" value={stats.computeCalls.toLocaleString()} />
          <Row label="Triangles" value={stats.triangles.toLocaleString()} />
          <Row label="Geometries" value={stats.geometries.toLocaleString()} />
          <Row label="Textures" value={stats.textures.toLocaleString()} />
        </Section>

        <Section title="Project counters">
          <Row
            label="Texture upload"
            value={`${formatBytes(stats.textureUploadBytesPerSecond)}/s`}
          />
          <Row label="Upload events" value={stats.textureUploads.toLocaleString()} />
          <Row
            label="Buffer upload"
            value={`${formatBytes(stats.bufferUploadBytesPerSecond)}/s`}
          />
          <Row label="Buffer events" value={stats.bufferUploads.toLocaleString()} />
          <Row label="Compute dispatch" value={stats.computeDispatches.toLocaleString()} />
          <Row label="Collider candidates" value={stats.colliderCandidates.toLocaleString()} />
          <Row label="Collider registered / active" value={`${readCpuGauge('colliderRegistered')} / ${readCpuGauge('colliderActive')}`} />
          <Row label="Collider searches (session)" value={readCpuGauge('colliderSearches').toLocaleString()} />
          <Row label="Aim casts / cache hits" value={`${formatCount(stats.cpuCounters['Aim physics casts'])} / ${formatCount(stats.cpuCounters['Aim cache hits'])}`} />
          <Row label="Move input → submit ms" value={readCpuGauge('inputSubmitMs:move').toFixed(2)} />
          <Row label="Look input → submit ms" value={readCpuGauge('inputSubmitMs:look').toFixed(2)} />
          <Row label="Weapon input → submit ms" value={readCpuGauge('inputSubmitMs:weapon').toFixed(2)} />
          <Row label="Compute submit CPU" value={formatTiming(stats.cpuSections['Compute submit CPU'] ?? null)} />
          <Row label="VFX active / sleeping" value={`${formatCount(stats.cpuCounters['VFX active updates'])} / ${formatCount(stats.cpuCounters['VFX sleeping updates'])}`} />
        </Section>

        <Section title="Capabilities" last>
          <Row label="Compute" value={formatSupport(capabilities.compute)} />
          <Row label="Timestamp" value={formatSupport(capabilities.timestampQuery)} />
          <Row
            label="Indirect first"
            value={formatSupport(capabilities.indirectFirstInstance)}
          />
          <Row
            label="Storage binding"
            value={formatLimitBytes(capabilities.limits.maxStorageBufferBindingSize)}
          />
          <Row
            label="Workgroup invoc."
            value={formatLimit(capabilities.limits.maxComputeInvocationsPerWorkgroup)}
          />
          <Row
            label="Workgroup size X"
            value={formatLimit(capabilities.limits.maxComputeWorkgroupSizeX)}
          />
        </Section>
          </div>
        </details>
      </div>
    </Html>
  );
}

async function resolveGpuTimings(renderer: WebGPURenderer): Promise<GpuTimings> {
  try {
    const [computeMs, renderMs] = await Promise.all([
      renderer.resolveTimestampsAsync(TimestampQuery.COMPUTE),
      renderer.resolveTimestampsAsync(TimestampQuery.RENDER),
    ]);
    return {
      renderMs: typeof renderMs === 'number' ? renderMs : null,
      computeMs: typeof computeMs === 'number' ? computeMs : null,
    };
  } catch (error) {
    console.warn('[SceneMonitor] GPU timestamp query failed', error);
    return { renderMs: null, computeMs: null };
  }
}

function Section({
  title,
  last = false,
  children,
}: {
  title: string;
  last?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div style={{ marginBottom: last ? 0 : 8 }}>
      <div style={sectionTitleStyle}>{title}</div>
      {children}
    </div>
  );
}

function Row({
  label,
  value,
  valueColor,
}: {
  label: string;
  value: string;
  valueColor?: string;
}) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
      <span style={{ color: '#94a3b8' }}>{label}</span>
      <span
        style={{
          color: valueColor ?? '#f1f5f9',
          fontVariantNumeric: 'tabular-nums',
          fontWeight: 600,
        }}
      >
        {value}
      </span>
    </div>
  );
}

function formatTiming(value: number | null): string {
  return value == null ? 'N/A' : `${value.toFixed(2)} ms`;
}

function formatCount(value: number | undefined): string {
  return value == null ? 'N/A' : value.toFixed(1);
}

function formatSupport(value: boolean): string {
  return value ? 'yes' : 'no';
}

function formatLimit(value: number | null): string {
  return value == null ? 'N/A' : value.toLocaleString();
}

function formatLimitBytes(value: number | null): string {
  return value == null ? 'N/A' : formatBytes(value);
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value.toFixed(0)} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KiB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MiB`;
}

const panelStyle: React.CSSProperties = {
  width: 290,
  padding: '10px 14px',
  background: 'rgba(15, 23, 42, 0.82)',
  border: '1px solid rgba(148, 163, 184, 0.25)',
  borderRadius: 8,
  backdropFilter: 'blur(6px)',
  WebkitBackdropFilter: 'blur(6px)',
  color: '#e2e8f0',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: 12,
  lineHeight: 1.5,
  letterSpacing: 0.2,
  boxShadow: '0 4px 14px rgba(0, 0, 0, 0.25)',
  pointerEvents: 'auto',
};

const detailsStyle: React.CSSProperties = {
  borderTop: '1px solid rgba(148, 163, 184, 0.2)',
  paddingTop: 6,
};

const detailsSummaryStyle: React.CSSProperties = {
  color: '#cbd5e1',
  cursor: 'pointer',
  fontSize: 11,
};

const detailsContentStyle: React.CSSProperties = {
  overflowY: 'auto',
  marginTop: 8,
  paddingRight: 4,
  overscrollBehavior: 'contain',
};

const headerStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr auto 8px',
  alignItems: 'center',
  gap: 8,
  marginBottom: 8,
  paddingBottom: 6,
  borderBottom: '1px solid rgba(148, 163, 184, 0.2)',
  fontSize: 11,
  textTransform: 'uppercase',
  color: '#94a3b8',
};

const sectionTitleStyle: React.CSSProperties = {
  marginBottom: 2,
  color: '#64748b',
  fontSize: 10,
  textTransform: 'uppercase',
};
