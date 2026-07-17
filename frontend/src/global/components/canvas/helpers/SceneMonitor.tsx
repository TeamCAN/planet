import { useThree, useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { useRef, useState } from 'react';

type Stats = {
  fps: number;
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
};

// Displays a live overlay of rendering stats (FPS, draw calls, triangles, geometries, textures).
export default function SceneMonitor() {
  const { gl, size } = useThree();
  const [stats, setStats] = useState<Stats>({
    fps: 0,
    calls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
  });

  const frameCountRef = useRef(0);
  const lastUpdateRef = useRef(performance.now());

  // Every frame, tally frame count and recompute stats twice a second from renderer info.
  useFrame(() => {
    frameCountRef.current += 1;
    const now = performance.now();
    const elapsed = now - lastUpdateRef.current;

    if (elapsed >= 500) {
      const fps = (frameCountRef.current * 1000) / elapsed;
      setStats({
        fps,
        calls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
      });
      frameCountRef.current = 0;
      lastUpdateRef.current = now;
    }
  });

  // Color-code FPS: green when healthy, yellow when degraded, red when poor.
  const fpsColor =
    stats.fps >= 55 ? '#4ade80' : stats.fps >= 30 ? '#facc15' : '#f87171';

  return (
    <Html
      calculatePosition={() => [12, size.height / 2]}
      style={{
        pointerEvents: 'none',
        userSelect: 'none',
      }}
    >
      <div
        style={{
          transform: 'translateY(-50%)',
          minWidth: 180,
          padding: '10px 14px',
          background: 'rgba(15, 23, 42, 0.78)',
          border: '1px solid rgba(148, 163, 184, 0.25)',
          borderRadius: 8,
          backdropFilter: 'blur(6px)',
          WebkitBackdropFilter: 'blur(6px)',
          color: '#e2e8f0',
          fontFamily:
            'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
          fontSize: 12,
          lineHeight: 1.5,
          letterSpacing: 0.2,
          boxShadow: '0 4px 14px rgba(0, 0, 0, 0.25)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 6,
            paddingBottom: 6,
            borderBottom: '1px solid rgba(148, 163, 184, 0.2)',
            fontSize: 11,
            textTransform: 'uppercase',
            color: '#94a3b8',
          }}
        >
          <span>Scene Monitor</span>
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

        <Row label="FPS" value={stats.fps.toFixed(0)} valueColor={fpsColor} />
        <Row label="Draw Calls" value={stats.calls.toLocaleString()} />
        <Row label="Triangles" value={stats.triangles.toLocaleString()} />
        <Row label="Geometries" value={stats.geometries.toLocaleString()} />
        <Row label="Textures" value={stats.textures.toLocaleString()} />
      </div>
    </Html>
  );
}

// Renders a single labeled stat row (e.g. "FPS: 60") with optional value color.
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
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        gap: 16,
      }}
    >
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
