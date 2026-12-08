import { BufferAttribute, BufferGeometry } from 'three';
import { BIOME_WEIGHTS_ATTRIBUTE } from '@/features/biome';

export class IcePlateRuntimeWorker {
  readonly sources: readonly BufferGeometry[];
  constructor(sources: readonly BufferGeometry[] = []) { this.sources = sources; }
  private worker: Worker | null = null;
  private reject: ((reason: Error) => void) | null = null;

  generate(source: BufferGeometry): Promise<BufferGeometry | null> {
    if (this.reject) return Promise.reject(new Error('Ice worker already busy'));
    const position = source.getAttribute('position'), weights = source.getAttribute(BIOME_WEIGHTS_ATTRIBUTE);
    if (!position || !weights) return Promise.resolve(null);
    const worker = this.worker ??= new Worker(new URL('./icePlate.worker.ts', import.meta.url), { type: 'module' });
    return new Promise((resolve, reject) => {
      this.reject = reject;
      worker.onerror = (event) => { this.dispose(new Error(event.message)); };
      worker.onmessage = (event: MessageEvent<{ error?: string; position?: Float32Array; color?: Float32Array; normal?: Float32Array }>) => {
        this.reject = null;
        const data = event.data;
        if (data.error) { reject(new Error(data.error)); return; }
        if (!data.position) { resolve(null); return; }
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new BufferAttribute(data.position, 3));
        if (data.color) geometry.setAttribute('color', new BufferAttribute(data.color, 3));
        if (data.normal) geometry.setAttribute('normal', new BufferAttribute(data.normal, 3));
        geometry.computeBoundingSphere();
        resolve(geometry);
      };
      // 원본 지형을 detach하지 않고 대기 요청 하나만 Worker에 전달
      try { worker.postMessage({ position: position.array, weights: weights.array, itemSize: weights.itemSize }); }
      catch (error) { this.dispose(error instanceof Error ? error : new Error(String(error))); }
    });
  }

  dispose(reason = new Error('Ice generation cancelled')): void {
    if (this.worker) {
      this.worker.onmessage = null;
      this.worker.onerror = null;
      this.worker.terminate();
      this.worker = null;
    }
    const reject = this.reject;
    this.reject = null;
    reject?.(reason);
  }
}
