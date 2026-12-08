import { BufferAttribute, BufferGeometry } from 'three';
import { BIOME_WEIGHTS_ATTRIBUTE } from '@/features/biome';
import { buildIcePlateGeometry } from './icePlateGeometry';

self.onmessage = (event: MessageEvent<{ position: Float32Array; weights: Float32Array; itemSize: number }>) => {
  try {
    const source = new BufferGeometry();
    source.setAttribute('position', new BufferAttribute(event.data.position, 3));
    source.setAttribute(BIOME_WEIGHTS_ATTRIBUTE, new BufferAttribute(event.data.weights, event.data.itemSize));
    const geometry = buildIcePlateGeometry(source);
    const position = geometry?.getAttribute('position')?.array as Float32Array | undefined;
    const color = geometry?.getAttribute('color')?.array as Float32Array | undefined;
    const normal = geometry?.getAttribute('normal')?.array as Float32Array | undefined;
    self.postMessage({ position, color, normal }, { transfer: [position, color, normal].filter((value) => value !== undefined).map((value) => value.buffer as ArrayBuffer) });
    geometry?.dispose();
    source.dispose();
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
