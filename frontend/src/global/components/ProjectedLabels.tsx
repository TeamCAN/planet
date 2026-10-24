import { createContext, useContext, useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Html } from '@react-three/drei';
import { addAfterEffect, useThree } from '@react-three/fiber';
import { Group, Matrix4, Vector3, type Camera, type PerspectiveCamera, type OrthographicCamera } from 'three';
import { beginCpuSection, endCpuSection } from '@/global/utils/cpuFrameProfiler';

interface Entry { anchor: Group; element: HTMLDivElement; factor: number; last: string; initialized: boolean; ancestorVisible: boolean; matrix: Matrix4 }
interface Registry { container: HTMLDivElement; entries: Set<Entry> }
const Context = createContext<Registry | null>(null);

export function ProjectedLabels({ children }: { children: ReactNode }) {
  const canvas = useThree(state => state.gl.domElement);
  const get = useThree(state => state.get);
  const registry = useMemo<Registry>(() => ({ container: document.createElement('div'), entries: new Set() }), []);
  const position = useMemo(() => new Vector3(), []);
  const projected = useMemo(() => new Vector3(), []);
  const view = useRef({ camera: null as Camera | null, world: new Matrix4(), projection: new Matrix4(), width: -1, height: -1 });
  useLayoutEffect(() => {
    const container = registry.container;
    Object.assign(container.style, { position: 'absolute', inset: '0', pointerEvents: 'none', overflow: 'hidden' });
    canvas.parentElement?.appendChild(container);
    return () => container.remove();
  }, [canvas, registry]);
  useLayoutEffect(() => addAfterEffect(() => {
    if (!registry.entries.size || !get().internal.active) return;
    const scope = beginCpuSection('DOM labels projection');
    try {
    const { camera, size } = get();
    const previous = view.current;
    const changed = previous.camera !== camera || !previous.world.equals(camera.matrixWorld)
      || !previous.projection.equals(camera.projectionMatrix) || previous.width !== size.width || previous.height !== size.height;
    previous.camera = camera; previous.world.copy(camera.matrixWorld); previous.projection.copy(camera.projectionMatrix);
    previous.width = size.width; previous.height = size.height;
    const perspective = camera as PerspectiveCamera;
    const orthographic = camera as OrthographicCamera;
    const m = camera.matrixWorld.elements;
    for (const entry of registry.entries) {
      let shown = true;
      for (let parent: Group | null = entry.anchor; parent; parent = parent.parent as Group | null) if (!parent.visible) { shown = false; break; }
      if (entry.initialized && !changed && entry.ancestorVisible === shown && entry.matrix.equals(entry.anchor.matrixWorld)) continue;
      entry.initialized = true; entry.ancestorVisible = shown; entry.matrix.copy(entry.anchor.matrixWorld);
      position.setFromMatrixPosition(entry.anchor.matrixWorld);
      projected.copy(position).applyMatrix4(camera.matrixWorldInverse);
      if (projected.z >= 0) shown = false;
      projected.copy(position).project(camera);
      shown &&= Math.abs(projected.x) <= 1.2 && Math.abs(projected.y) <= 1.2 && projected.z <= 1;
      if (!shown) { if (entry.last !== 'hidden') entry.element.style.display = 'none'; entry.last = 'hidden'; continue; }
      const distance = Math.hypot(position.x - m[12], position.y - m[13], position.z - m[14]);
      const scale = perspective.isPerspectiveCamera ? entry.factor / (2 * Math.tan(perspective.fov * Math.PI / 360) * Math.max(distance, 0.0001)) : entry.factor * orthographic.zoom;
      const transform = `translate3d(${(projected.x * 0.5 + 0.5) * size.width}px,${(-projected.y * 0.5 + 0.5) * size.height}px,0) scale(${scale})`;
      if (entry.last !== transform) {
        entry.element.style.display = '';
        entry.element.style.transform = transform;
        entry.element.style.zIndex = String(Math.round(10 * (1 - Math.min(1, Math.max(0, (distance - camera.near) / (camera.far - camera.near))))));
        entry.last = transform;
      }
    }
    } finally { endCpuSection(scope); }
  }), [get, position, projected, registry]);
  return <Context.Provider value={registry}>{children}</Context.Provider>;
}

export function ProjectedLabel({ children, distanceFactor = 12, style }: { children: ReactNode; distanceFactor?: number; style?: CSSProperties }) {
  const registry = useContext(Context);
  const anchor = useRef<Group>(null);
  const element = useMemo(() => document.createElement('div'), []);
  const domRoot = useRef<Root | null>(null);
  useLayoutEffect(() => {
    if (!registry || !anchor.current) return;
    Object.assign(element.style, { position: 'absolute', left: '0', top: '0', transformOrigin: '0 0', pointerEvents: 'none', display: 'none' });
    const entry: Entry = { anchor: anchor.current, element, factor: distanceFactor, last: 'hidden', initialized: false, ancestorVisible: true, matrix: new Matrix4() };
    const root = createRoot(element); domRoot.current = root;
    registry.entries.add(entry); registry.container.appendChild(element);
    return () => { registry.entries.delete(entry); element.remove(); domRoot.current = null; root.unmount(); };
  }, [registry, element, distanceFactor]);
  useLayoutEffect(() => {
    domRoot.current?.render(<div style={{ ...style, transform: 'translate(-50%, -50%)' }}>{children}</div>);
  }, [registry, children, style, distanceFactor]);
  if (!registry) return <Html center distanceFactor={distanceFactor} style={style} zIndexRange={[10, 0]}>{children}</Html>;
  return <group ref={anchor} />;
}
