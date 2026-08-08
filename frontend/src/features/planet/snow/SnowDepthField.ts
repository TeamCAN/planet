import * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { texture } from 'three/tsl';
import { planetSettings } from '@/features/planet/constants';
import { SnowChunkStore } from './snowChunkStore';

// 눈 카메라 창의 CPU 텍스처와 영구 청크 저장소 동기화

export interface SnowDepthFieldConfig {
    // 눈 깊이 텍스처 해상도
    rtSize: number;
    // snow cam ortho half-extent (월드 단위)
    orthoHalfSize: number;
    // snow cam 높이 (sphereUp 방향)
    camHeight: number;
    // hasSnowAt() true 판정 임계값
    threshold: number;
    // brush 가장자리 sharpness (0 = soft, 1 = step)
    brushHardness: number;
    // recenter 트리거 비율 (orthoHalfSize * ratio 이상 멀어지면)
    recenterRatio: number;
    // recenter refill을 한 프레임에 처리할 행 수
    recenterRowsPerFrame: number;
    // trail step size = radius * ratio
    trailSubdivisionRatio: number;
}

const DEFAULTS: SnowDepthFieldConfig = {
    rtSize: 1024,
    orthoHalfSize: 150,
    camHeight: Math.max(1500, planetSettings.mountainHeight + 200),
    threshold: 0.5,
    brushHardness: 0.92,
    recenterRatio: 0.75,
    recenterRowsPerFrame: 64,
    trailSubdivisionRatio: 0.25,
};

const PLANET_CENTER = new THREE.Vector3(0, 0, 0);

class SnowDepthFieldImpl {
    private _config: SnowDepthFieldConfig = { ...DEFAULTS };
    private _gl: WebGPURenderer | null = null;
    private _initialized = false;

    private _cpuMirror: Uint8Array | null = null;
    // recenter 시 이전 window 보존용 mirror (sharp 유지)
    private _pendingCpuMirror: Uint8Array | null = null;

    // Snow cam
    private _snowCam: THREE.OrthographicCamera | null = null;
    private _pendingSnowCam: THREE.OrthographicCamera | null = null;
    private _snowCamCenter = new THREE.Vector3();
    private _snowCamCentered = false;

    // 이전 cam frame (recenter 시 window 영역 재투영용)
    private _pendingCamCenter = new THREE.Vector3();
    private _pendingCamRight = new THREE.Vector3();
    private _pendingCamUp = new THREE.Vector3();
    private _pendingCamVP = new THREE.Matrix4();
    private _pendingRefillRow = -1;

    // 재중심화 시 청크 저장소를 텍스처로 올리는 연결 객체
    private _refillTex: THREE.DataTexture | null = null;

    // material이 by-reference로 보유하는 공유 uniform들
    public readonly snowDepthUniform: { value: THREE.Texture };
    public readonly snowDepthNode: ReturnType<typeof texture>;
    public readonly snowCamVPUniform: { value: THREE.Matrix4 };
    public readonly snowCamRightUniform: { value: THREE.Vector3 };
    public readonly snowCamUpUniform: { value: THREE.Vector3 };
    public readonly snowWorldPerTexelUniform: { value: number };
    public readonly snowRtTexelSizeUniform: { value: number };
    public readonly snowOrthoHalfSizeUniform: { value: number };

    // scratch
    private _tmpV1 = new THREE.Vector3();
    private _tmpV2 = new THREE.Vector3();
    private _tmpV3 = new THREE.Vector3();
    private _tmpV4 = new THREE.Vector3();

    // Sets up placeholder uniforms so materials referencing this singleton have valid values before init()
    constructor() {
        // 초기화 전 전체 눈 상태를 나타내는 임시 텍스처
        const fallback = new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat);
        fallback.needsUpdate = true;
        this.snowDepthUniform = { value: fallback };
        this.snowDepthNode = texture(fallback);
        this.snowCamVPUniform = { value: new THREE.Matrix4() };
        this.snowCamRightUniform = { value: new THREE.Vector3(1, 0, 0) };
        this.snowCamUpUniform = { value: new THREE.Vector3(0, 1, 0) };
        this.snowWorldPerTexelUniform = { value: (2 * DEFAULTS.orthoHalfSize) / DEFAULTS.rtSize };
        this.snowRtTexelSizeUniform = { value: 1 / DEFAULTS.rtSize };
        this.snowOrthoHalfSizeUniform = { value: DEFAULTS.orthoHalfSize };
    }

    get config(): Readonly<SnowDepthFieldConfig> {
        return this._config;
    }

    get threshold(): number {
        return this._config.threshold;
    }

    // 렌더러가 바뀔 때 눈 깊이 리소스 재생성
    init(gl: WebGPURenderer, config?: Partial<SnowDepthFieldConfig>): void {
        if (this._initialized && this._gl === gl) return;
        this._gl = gl;
        if (config) Object.assign(this._config, config);
        this._refillTex?.dispose();
        this._refillTex = null;
        this._snowCamCentered = false;
        this._pendingRefillRow = -1;
        this._setupResources();
        this._initialized = true;
    }

    // 눈 깊이 텍스처와 카메라 리소스 생성
    private _setupResources(): void {
        const cfg = this._config;

        this._cpuMirror = new Uint8Array(cfg.rtSize * cfg.rtSize);
        this._cpuMirror.fill(255);
        this._pendingCpuMirror = new Uint8Array(cfg.rtSize * cfg.rtSize);
        this._refillTex = new THREE.DataTexture(
            this._cpuMirror,
            cfg.rtSize,
            cfg.rtSize,
            THREE.RedFormat,
            THREE.UnsignedByteType,
        );
        this._refillTex.minFilter = THREE.LinearFilter;
        this._refillTex.magFilter = THREE.LinearFilter;
        this._refillTex.generateMipmaps = false;
        this._refillTex.needsUpdate = true;
        this.snowDepthUniform.value = this._refillTex;
        this.snowDepthNode.value = this._refillTex;
        this.snowWorldPerTexelUniform.value = (2 * cfg.orthoHalfSize) / cfg.rtSize;
        this.snowRtTexelSizeUniform.value = 1 / cfg.rtSize;
        this.snowOrthoHalfSizeUniform.value = cfg.orthoHalfSize;

        this._snowCam = new THREE.OrthographicCamera(
            -cfg.orthoHalfSize, cfg.orthoHalfSize,
            cfg.orthoHalfSize, -cfg.orthoHalfSize,
            0.1, cfg.camHeight * 2,
        );
        this._pendingSnowCam = this._snowCam.clone();

    }

    // snowball 위치 기반 frame 단위 update (필요 시 recenter)
    update(snowballPos: THREE.Vector3): void {
        if (!this._initialized || !this._snowCam) return;
        if (snowballPos.lengthSq() < 1e-8) return;

        if (!this._snowCamCentered) {
            this._activateCamera(snowballPos);
            return;
        }

        if (this._pendingRefillRow >= 0) {
            this._processPendingRefill();
            return;
        }

        // cam center 접평면 상의 거리 측정
        const sphereUp = this._tmpV1.copy(this._snowCamCenter).sub(PLANET_CENTER).normalize();
        const toBall = this._tmpV2.copy(snowballPos).sub(this._snowCamCenter);
        const alongUp = sphereUp.dot(toBall);
        const tangentDist = Math.sqrt(Math.max(0, toBall.lengthSq() - alongUp * alongUp));

        if (tangentDist > this._config.orthoHalfSize * this._config.recenterRatio) {
            this._beginRecenter(snowballPos);
        }
    }

    private _activateCamera(snowballPos: THREE.Vector3): void {
        if (!this._snowCam) return;
        this._snowCamCenter.copy(snowballPos);
        this._configureCamera(
            this._snowCam,
            this._snowCamCenter,
            this.snowCamRightUniform.value,
            this.snowCamUpUniform.value,
            this.snowCamVPUniform.value,
        );
        this._snowCamCentered = true;
    }

    private _beginRecenter(snowballPos: THREE.Vector3): void {
        if (!this._pendingSnowCam || !this._pendingCpuMirror) return;
        this._pendingCamCenter.copy(snowballPos);
        this._configureCamera(
            this._pendingSnowCam,
            this._pendingCamCenter,
            this._pendingCamRight,
            this._pendingCamUp,
            this._pendingCamVP,
        );
        this._pendingRefillRow = 0;
    }

    private _configureCamera(
        camera: THREE.OrthographicCamera,
        center: THREE.Vector3,
        rightOut: THREE.Vector3,
        upOut: THREE.Vector3,
        vpOut: THREE.Matrix4,
    ): void {
        const sphereUp = this._tmpV1.copy(center).sub(PLANET_CENTER).normalize();
        camera.position.copy(center).addScaledVector(sphereUp, this._config.camHeight);

        const ref = this._tmpV2.set(0, 1, 0);
        if (Math.abs(sphereUp.dot(ref)) > 0.99) ref.set(0, 0, 1);
        const right = this._tmpV3.crossVectors(ref, sphereUp).normalize();
        camera.up.crossVectors(sphereUp, right).normalize();
        camera.lookAt(center);
        camera.updateMatrixWorld(true);
        camera.updateProjectionMatrix();
        camera.matrixWorld.extractBasis(rightOut, upOut, this._tmpV4);
        vpOut.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    }

    private _processPendingRefill(): void {
        if (!this._cpuMirror || !this._pendingCpuMirror || this._pendingRefillRow < 0) return;
        const cfg = this._config;
        const size = cfg.rtSize;
        const endRow = Math.min(
            size,
            this._pendingRefillRow + Math.max(1, Math.floor(cfg.recenterRowsPerFrame)),
        );
        const center = this._pendingCamCenter;
        const camR = this._pendingCamRight;
        const camU = this._pendingCamUp;
        const invSize = 1 / size;
        const fullExtent = cfg.orthoHalfSize * 2;
        const invFullExtent = 1 / fullExtent;
        const active = this._cpuMirror;
        const activeCenter = this._snowCamCenter;
        const activeRight = this.snowCamRightUniform.value;
        const activeUp = this.snowCamUpUniform.value;

        for (let y = this._pendingRefillRow; y < endRow; y++) {
            const ly = ((y + 0.5) * invSize - 0.5) * fullExtent;
            const offUx = ly * camU.x;
            const offUy = ly * camU.y;
            const offUz = ly * camU.z;
            const row = y * size;

            for (let x = 0; x < size; x++) {
                const lx = ((x + 0.5) * invSize - 0.5) * fullExtent;
                const wx = center.x + lx * camR.x + offUx;
                const wy = center.y + lx * camR.y + offUy;
                const wz = center.z + lx * camR.z + offUz;
                const dx = wx - activeCenter.x;
                const dy = wy - activeCenter.y;
                const dz = wz - activeCenter.z;
                const u = (dx * activeRight.x + dy * activeRight.y + dz * activeRight.z)
                    * invFullExtent + 0.5;
                const v = (dx * activeUp.x + dy * activeUp.y + dz * activeUp.z)
                    * invFullExtent + 0.5;

                if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
                    const fx = u * size - 0.5;
                    const fy = v * size - 0.5;
                    const x0 = Math.max(0, Math.min(size - 2, Math.floor(fx)));
                    const y0 = Math.max(0, Math.min(size - 2, Math.floor(fy)));
                    const tx = fx - x0;
                    const ty = fy - y0;
                    const i00 = active[y0 * size + x0];
                    const i10 = active[y0 * size + x0 + 1];
                    const i01 = active[(y0 + 1) * size + x0];
                    const i11 = active[(y0 + 1) * size + x0 + 1];
                    this._pendingCpuMirror[row + x] = (
                        (1 - tx) * (1 - ty) * i00
                        + tx * (1 - ty) * i10
                        + (1 - tx) * ty * i01
                        + tx * ty * i11
                    ) | 0;
                } else {
                    this._pendingCpuMirror[row + x] = (
                        SnowChunkStore.sample(wx, wy, wz) * 255
                    ) | 0;
                }
            }
        }

        this._pendingRefillRow = endRow;
        if (endRow >= size) this._commitPendingRecenter();
    }

    private _commitPendingRecenter(): void {
        if (!this._cpuMirror || !this._pendingCpuMirror) return;
        const previousMirror = this._cpuMirror;
        this._cpuMirror = this._pendingCpuMirror;
        this._pendingCpuMirror = previousMirror;
        this._snowCamCenter.copy(this._pendingCamCenter);
        this._pendingRefillRow = -1;
        this._activateCamera(this._snowCamCenter);
        this._uploadCpuMirror();
    }

    private _uploadCpuMirror(): void {
        if (!this._refillTex || !this._cpuMirror) return;
        const size = this._config.rtSize;
        this._refillTex.image.data = this._cpuMirror;
        this._refillTex.image.width = size;
        this._refillTex.image.height = size;
        this._refillTex.needsUpdate = true;
    }

    // 두 월드 좌표 사이를 CPU 미러와 영구 청크 저장소에 기록
    stampTrail(fromWorld: THREE.Vector3, toWorld: THREE.Vector3, radius: number): void {
        if (!this._initialized || !this._gl || !this._snowCam) return;
        if (radius <= 0) return;
        if (this._cpuMirror) {
            this._stampCpuTrailInto(
                this._cpuMirror,
                this.snowCamVPUniform.value,
                fromWorld,
                toWorld,
                radius,
            );
        }
        if (this._pendingCpuMirror && this._pendingRefillRow >= 0) {
            this._stampCpuTrailInto(
                this._pendingCpuMirror,
                this._pendingCamVP,
                fromWorld,
                toWorld,
                radius,
            );
        }

        // 영구 청크 저장소에도 동일한 날카로운 브러시 적용
        SnowChunkStore.stampLine(
            fromWorld.x, fromWorld.y, fromWorld.z,
            toWorld.x, toWorld.y, toWorld.z,
            radius,
            this._config.trailSubdivisionRatio,
            this._config.brushHardness,
        );
        this._uploadCpuMirror();
    }

    // 활성/pending mirror에 같은 capsule trail을 기록한다.
    private _stampCpuTrailInto(
        target: Uint8Array,
        cameraVP: THREE.Matrix4,
        fromWorld: THREE.Vector3,
        toWorld: THREE.Vector3,
        radius: number,
    ): void {
        const cfg = this._config;
        const size = cfg.rtSize;

        const fromNdc = this._tmpV1.copy(fromWorld).applyMatrix4(cameraVP);
        const toNdc = this._tmpV2.copy(toWorld).applyMatrix4(cameraVP);
        const ax = (fromNdc.x * 0.5 + 0.5) * size;
        const ay = (fromNdc.y * 0.5 + 0.5) * size;
        const bx = (toNdc.x * 0.5 + 0.5) * size;
        const by = (toNdc.y * 0.5 + 0.5) * size;
        const pxRadius = (radius / cfg.orthoHalfSize) * (size * 0.5);
        if (pxRadius < 0.5) return;

        const rSq = pxRadius * pxRadius;
        const abx = bx - ax;
        const aby = by - ay;
        const abLenSq = abx * abx + aby * aby;
        const hardness = cfg.brushHardness;
        const invFalloff = 1 / Math.max(1e-4, 1 - hardness);

        const xMin = Math.max(0, Math.floor(Math.min(ax, bx) - pxRadius));
        const xMax = Math.min(size - 1, Math.ceil(Math.max(ax, bx) + pxRadius));
        const yMin = Math.max(0, Math.floor(Math.min(ay, by) - pxRadius));
        const yMax = Math.min(size - 1, Math.ceil(Math.max(ay, by) + pxRadius));

        for (let y = yMin; y <= yMax; y++) {
            for (let x = xMin; x <= xMax; x++) {
                const px = x + 0.5;
                const py = y + 0.5;
                const t = abLenSq > 1e-8
                    ? THREE.MathUtils.clamp(((px - ax) * abx + (py - ay) * aby) / abLenSq, 0, 1)
                    : 0;
                const dx = px - (ax + abx * t);
                const dy = py - (ay + aby * t);
                const d2 = dx * dx + dy * dy;
                if (d2 > rSq) continue;
                const distNorm = Math.sqrt(d2) / pxRadius;
                let erase: number;
                if (distNorm <= hardness) erase = 0;
                else {
                    const u = (distNorm - hardness) * invFalloff;
                    erase = u * u * (3 - 2 * u);
                }
                const eraseByte = (erase * 255) | 0;
                const idx = y * size + x;
                if (eraseByte < target[idx]) {
                    target[idx] = eraseByte;
                }
            }
        }
    }

    // 임계값 이상 snow가 남아있는지 (chunk store 위임)
    hasSnowAt(worldPos: THREE.Vector3): boolean {
        return SnowChunkStore.hasSnowAt(worldPos.x, worldPos.y, worldPos.z, this._config.threshold);
    }

    // 월드 좌표의 정규화 depth 0~1 (chunk store 위임)
    sampleDepth(worldPos: THREE.Vector3): number {
        return SnowChunkStore.sample(worldPos.x, worldPos.y, worldPos.z);
    }

    // GPU 텍스처와 내부 상태 정리
    dispose(): void {
        this._refillTex?.dispose();
        this._snowCam = null;
        this._pendingSnowCam = null;
        this._cpuMirror = null;
        this._pendingCpuMirror = null;
        this._refillTex = null;
        this._pendingRefillRow = -1;
        this._snowCamCentered = false;
        this._initialized = false;
    }
}

export const SnowDepthField = new SnowDepthFieldImpl();
