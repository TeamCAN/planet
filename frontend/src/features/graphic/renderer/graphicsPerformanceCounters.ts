export interface GraphicsPerformanceSnapshot {
  readonly textureUploadBytes: number;
  readonly textureUploads: number;
  readonly bufferUploadBytes: number;
  readonly bufferUploads: number;
  readonly computeDispatches: number;
}

class GraphicsPerformanceCounters {
  private textureUploadBytes = 0;
  private textureUploads = 0;
  private bufferUploadBytes = 0;
  private bufferUploads = 0;
  private computeDispatches = 0;

  recordTextureUpload(byteLength: number): void {
    this.textureUploadBytes += Math.max(0, byteLength);
    this.textureUploads += 1;
  }

  recordBufferUpload(byteLength: number): void {
    this.bufferUploadBytes += Math.max(0, byteLength);
    this.bufferUploads += 1;
  }

  recordComputeDispatch(count = 1): void {
    this.computeDispatches += Math.max(0, count);
  }

  takeSnapshot(): GraphicsPerformanceSnapshot {
    const snapshot = {
      textureUploadBytes: this.textureUploadBytes,
      textureUploads: this.textureUploads,
      bufferUploadBytes: this.bufferUploadBytes,
      bufferUploads: this.bufferUploads,
      computeDispatches: this.computeDispatches,
    };
    this.reset();
    return snapshot;
  }

  reset(): void {
    this.textureUploadBytes = 0;
    this.textureUploads = 0;
    this.bufferUploadBytes = 0;
    this.bufferUploads = 0;
    this.computeDispatches = 0;
  }
}

export const graphicsPerformanceCounters = new GraphicsPerformanceCounters();
