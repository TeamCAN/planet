/// <reference lib="webworker" />

import {
    buildSnowShellSubchunkPayload,
    type SnowGeometryConfig,
    type SnowShellSubchunkPayload,
} from './snowGeometry';

export interface SnowSubchunkWorkerRequest {
    id: number;
    key: string;
    descriptorId: string;
    config: Partial<SnowGeometryConfig>;
    chunkId: number;
    subdivisions: number;
    subJ: number;
    subK: number;
}

export interface SnowSubchunkWorkerResponse {
    id: number;
    key: string;
    descriptorId: string;
    payload?: SnowShellSubchunkPayload;
    error?: string;
}

const worker = self as unknown as DedicatedWorkerGlobalScope;

worker.onmessage = (event: MessageEvent<SnowSubchunkWorkerRequest>) => {
    const request = event.data;

    try {
        const payload = buildSnowShellSubchunkPayload(
            request.config,
            request.chunkId,
            request.subdivisions,
            request.subJ,
            request.subK,
        );
        const response: SnowSubchunkWorkerResponse = {
            id: request.id,
            key: request.key,
            descriptorId: request.descriptorId,
            payload,
        };

        worker.postMessage(response, [
            payload.position.buffer,
            payload.normal.buffer,
            payload.aSnowable.buffer,
            payload.index.buffer,
        ]);
    } catch (err) {
        const response: SnowSubchunkWorkerResponse = {
            id: request.id,
            key: request.key,
            descriptorId: request.descriptorId,
            error: err instanceof Error ? err.message : String(err),
        };
        worker.postMessage(response);
    }
};
