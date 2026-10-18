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

const UPDATE_INTERVAL_MS = 500;
const GPU_RESOLVE_INTERVAL_MS = 100;

interface Stats {
  readonly fps: number;
  readonly frameDeltaMs: number;
  readonly frameTimeRatio: number;
  readonly cpuAverageMs: number;
  readonly cpuP95Ms: number;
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
  const { gl, size } = useThree();
  const renderer = gl as unknown as WebGPURenderer;
  const [capabilities] = useState<RendererCapabilities>(
    () => readRendererCapabilities(renderer),
  );
  const [stats, setStats] = useState<Stats>(INITIAL_STATS);
  const frameStartRef = useRef(0);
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
    if (capabilities.timestampQuery) setRendererTimestampTracking(renderer, true);

    return () => {
      mountedRef.current = false;
      if (capabilities.timestampQuery) setRendererTimestampTracking(renderer, false);
    };
  }, [capabilities.timestampQuery, renderer]);

  // 모든 프레임 callback보다 먼저 CPU 측정 시작
  useFrame((_, delta) => {
    frameStartRef.current = performance.now();
    frameDeltaRef.current += delta;
  }, -1000);

  // 후처리 렌더까지 완료된 시점에서 CPU 측정 종료
  useFrame(() => {
    if (frameStartRef.current <= 0) return;
    cpuSamplesRef.current.push(performance.now() - frameStartRef.current);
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
    const gpuTimings = latestGpuTimingsRef.current;

    setStats({
      fps: (frameCountRef.current * 1000) / elapsed,
      frameDeltaMs: (frameDeltaRef.current * 1000) / frameCountRef.current,
      // 정상 프레임에서 1에 가까운 값으로 공유 시계의 시간 누락 감지
      frameTimeRatio: (frameDeltaRef.current * 1000) / elapsed,
      cpuAverageMs,
      cpuP95Ms: sortedCpuSamples[p95Index] ?? 0,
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

  }, 1000);

  const fpsColor = stats.fps >= 55
    ? '#4ade80'
    : stats.fps >= 30
      ? '#facc15'
      : '#f87171';

  return (
    <Html
      calculatePosition={() => [12, size.height / 2]}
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
          <Row label="Preparation" value={`${shaderStatus}: ${preparationLabel}`} />
          <Row label="Scene / spawn" value={`${sceneProgress}% / ${playerSpawnStatus}`} />
          <Row label="FPS" value={stats.fps.toFixed(0)} valueColor={fpsColor} />
          <Row label="R3F delta" value={`${stats.frameDeltaMs.toFixed(2)} ms`} />
          <Row label="Delta / real time" value={`${stats.frameTimeRatio.toFixed(2)}x`} />
          <Row label="CPU avg" value={`${stats.cpuAverageMs.toFixed(2)} ms`} />
          <Row label="CPU P95" value={`${stats.cpuP95Ms.toFixed(2)} ms`} />
          <Row label="GPU render" value={formatTiming(stats.gpuRenderMs)} />
          <Row label="GPU compute" value={formatTiming(stats.gpuComputeMs)} />
        </Section>

        <Section title="Renderer">
          <Row label="Render passes" value={stats.renderPasses.toLocaleString()} />
          <Row label="Draw calls" value={stats.drawCalls.toLocaleString()} />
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
  transform: 'translateY(-50%)',
  minWidth: 240,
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
