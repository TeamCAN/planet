import type { WebGPURenderer } from 'three/webgpu';
import { yieldToLoadingTask } from '@/global/utils/loadingScheduler';

interface ComputeNode { version: number; addEventListener?: (type: string, listener: () => void) => void }
interface ComputePipeline { computeProgram: object }
interface BackendData {
  module?: GPUProgrammableStage;
  pipeline?: GPUComputePipeline;
  layout?: { layoutGPU: GPUBindGroupLayout };
}
interface ComputeBackend {
  device?: GPUDevice;
  get: (object: object) => BackendData;
  createComputePipeline: (pipeline: ComputePipeline, bindings: object[]) => void;
  compute: (...args: unknown[]) => void;
}

export function enableAsyncComputePreparation(renderer: WebGPURenderer): void {
  const backend = renderer.backend as unknown as ComputeBackend;
  const device = backend.device;
  if (!device?.createComputePipelineAsync) return;
  const preparedVersions = new WeakMap<object, number>();
  const watched = new WeakSet<object>();
  const disposed = new WeakSet<object>();
  const _computeAsync = renderer.computeAsync;
  let queue = Promise.resolve();
  renderer.computeAsync = async function (...args: Parameters<typeof _computeAsync>) {
    const nodes = (Array.isArray(args[0]) ? args[0] : [args[0]]) as unknown as ComputeNode[];
    nodes.forEach((node) => {
      if (watched.has(node)) return;
      watched.add(node);
      node.addEventListener?.('dispose', () => { disposed.add(node); preparedVersions.delete(node); });
    });
    if (nodes.some((node) => disposed.has(node))) return;
    if (nodes.every((node) => preparedVersions.get(node) === node.version)) {
      this.compute(...args);
      return;
    }
    const preparation = queue.then(async () => {
      if (nodes.every((node) => preparedVersions.get(node) === node.version)) return;
      await yieldToLoadingTask();
      if (nodes.some((node) => disposed.has(node))) return;
      const createPipeline = backend.createComputePipeline;
      const dispatch = backend.compute;
      const pipelines: Promise<void>[] = [];
      // r182 compute는 동기 GPU 컴파일만 지원하므로 첫 제출에서 프로그램 생성과 실행 분리
      backend.createComputePipeline = (pipeline, bindings) => {
        const stage = backend.get(pipeline.computeProgram).module;
        if (!stage) throw new Error('Compute shader stage is missing');
        const layout = device.createPipelineLayout({ bindGroupLayouts: bindings.map((binding) => {
          const data = backend.get(binding);
          if (!data.layout) throw new Error('Compute binding layout is missing');
          return data.layout.layoutGPU;
        }) });
        const data = backend.get(pipeline);
        pipelines.push(device.createComputePipelineAsync({ compute: stage, layout }).then((compiled) => {
          if (!nodes.some((node) => disposed.has(node))) data.pipeline = compiled;
        }));
      };
      backend.compute = () => undefined;
      try { this.compute(...args); }
      finally {
        backend.createComputePipeline = createPipeline;
        backend.compute = dispatch;
      }
      await Promise.all(pipelines);
      nodes.forEach((node) => { if (!disposed.has(node)) preparedVersions.set(node, node.version); });
    });
    queue = preparation.catch(() => undefined);
    await preparation;
    if (nodes.some((node) => disposed.has(node))) return;
    this.compute(...args);
  };
}
