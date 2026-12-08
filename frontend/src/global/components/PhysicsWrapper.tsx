import { Physics } from "@react-three/rapier";
import { useAfterPhysicsStep, useBeforePhysicsStep } from '@react-three/rapier';
import { useEffect, useRef, useState } from "react";
import { useLevaRuntimeStore } from '@/global/stores/useLevaRuntimeStore';
import { isCpuFrameProfilerActive, recordCpuSection } from '@/global/utils/cpuFrameProfiler';
import { ProjectedLabels } from './ProjectedLabels';

function PhysicsCpuProfiler() {
  const startedAt = useRef(0);
  useBeforePhysicsStep(() => {
    startedAt.current = isCpuFrameProfilerActive() ? performance.now() : 0;
  });
  useAfterPhysicsStep(() => {
    if (startedAt.current > 0) recordCpuSection('Physics step window', performance.now() - startedAt.current);
  });
  return null;
}

// Wraps children in the Rapier Physics provider, pausing simulation when the tab is hidden and toggling debug rendering via Leva.
export function PhysicsWrapper({
  children,
  inactive = false,
}: {
  children: React.ReactNode;
  inactive?: boolean;
}) {
  const collider = useLevaRuntimeStore((state) => state.collider);

  const [paused, setPaused] = useState(typeof document !== "undefined" && document.visibilityState === "hidden");
  // Pause physics simulation whenever the document tab becomes hidden, resume when visible again.
  useEffect(() => {
    const handler = () => setPaused(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, []);

  return (
    <Physics gravity={[0, 0, 0]} timeStep="vary" paused={paused || inactive} debug={collider}>
      <ProjectedLabels><PhysicsCpuProfiler />{children}</ProjectedLabels>
    </Physics>
  );
}
