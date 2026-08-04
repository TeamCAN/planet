import * as THREE from 'three';
import brushGlsl from '@/features/graphic/shader/glsl/snowBrush.glsl?raw';
import { planetSettings } from '@/features/planet/constants';
import { SnowChunkStore } from './snowChunkStore';

// snow cam window RT + brush stamp (GPU) + chunk store mirror

// GLSL 파일에서 #pragma 섹션 추출
function extractPragma(src: string, name: string): string {
    const re = new RegExp(`//\\s*#pragma\\s+${name}\\s*\\n([\\s\\S]*?)(?=//\\s*#pragma|$)`);
    const m = src.match(re);
    if (!m) {
        console.warn(`[Snow] extractPragma: section "${name}" not found`);
        return '';
    }
    return m[1].trim();
}

const brushVertex = extractPragma(brushGlsl, 'BRUSH_VERTEX');
const brushFragment = extractPragma(brushGlsl, 'BRUSH_FRAGMENT');

export interface SnowDepthFieldConfig {
    // RT 해상도 (정사각)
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
    private _gl: THREE.WebGLRenderer | null = null;
    private _initialized = false;

    // snow depth RT (R 채널, 0=erased ~ 255=full)
    private _rt: THREE.WebGLRenderTarget | null = null;
    private _impactRt: THREE.WebGLRenderTarget | null = null;
    private _cpuMirror: Uint8Array | null = null;
    private _impactCpuMirror: Uint8Array | null = null;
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

    // Brush rendering
    private _brushScene: THREE.Scene | null = null;
    private _brushMesh: THREE.Mesh | null = null;
    private _brushMaterial: THREE.ShaderMaterial | null = null;

    // recenter 시 chunk store → RT 업로드용 bridge
    private _refillTex: THREE.DataTexture | null = null;

    // material이 by-reference로 보유하는 공유 uniform들
    public readonly snowDepthUniform: { value: THREE.Texture };
    public readonly impactDepthUniform: { value: THREE.Texture };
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
    private _tmpMatrix = new THREE.Matrix4();

    // Sets up placeholder uniforms so materials referencing this singleton have valid values before init()
    constructor() {
        // RT 생성 전 임시 fallback (full snow)
        const fallback = new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat);
        fallback.needsUpdate = true;
        this.snowDepthUniform = { value: fallback };
        this.impactDepthUniform = { value: fallback };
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

    // gl이 같으면 1회 초기화. 새 Canvas/컨텍스트면 RT를 새 컨텍스트로 재생성
    init(gl: THREE.WebGLRenderer, config?: Partial<SnowDepthFieldConfig>): void {
        if (this._initialized && this._gl === gl) return;
        // gl이 바뀌었거나 첫 호출 → 리소스 재생성 (이전 RT는 이전 컨텍스트와 함께 GC됨)
        this._gl = gl;
        if (config) Object.assign(this._config, config);
        this._rt?.dispose();
        this._impactRt?.dispose();
        this._rt = null;
        this._impactRt = null;
        this._refillTex?.dispose();
        this._refillTex = null;
        this._brushMaterial?.dispose();
        this._brushMesh?.geometry.dispose();
        this._brushMaterial = null;
        this._brushMesh = null;
        this._brushScene = null;
        this._snowCamCentered = false;
        this._pendingRefillRow = -1;
        this._setupResources();
        this._initialized = true;
    }

    // RT, cam, brush 리소스 생성
    private _setupResources(): void {
        const cfg = this._config;

        this._rt = new THREE.WebGLRenderTarget(cfg.rtSize, cfg.rtSize, {
            format: THREE.RedFormat,
            type: THREE.UnsignedByteType,
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            generateMipmaps: false,
            depthBuffer: false,
            stencilBuffer: false,
        });
        this._impactRt = this._rt.clone();
        this._clearRT();
        this.snowDepthUniform.value = this._rt.texture;
        this.impactDepthUniform.value = this._impactRt.texture;
        this.snowWorldPerTexelUniform.value = (2 * cfg.orthoHalfSize) / cfg.rtSize;
        this.snowRtTexelSizeUniform.value = 1 / cfg.rtSize;
        this.snowOrthoHalfSizeUniform.value = cfg.orthoHalfSize;

        this._cpuMirror = new Uint8Array(cfg.rtSize * cfg.rtSize);
        this._cpuMirror.fill(255);
        this._impactCpuMirror = new Uint8Array(cfg.rtSize * cfg.rtSize);
        this._impactCpuMirror.fill(255);
        this._pendingCpuMirror = new Uint8Array(cfg.rtSize * cfg.rtSize);

        this._snowCam = new THREE.OrthographicCamera(
            -cfg.orthoHalfSize, cfg.orthoHalfSize,
            cfg.orthoHalfSize, -cfg.orthoHalfSize,
            0.1, cfg.camHeight * 2,
        );
        this._pendingSnowCam = this._snowCam.clone();

        // brush material (min-blend으로 carving)
        this._brushMaterial = new THREE.ShaderMaterial({
            vertexShader: brushVertex,
            fragmentShader: brushFragment,
            uniforms: {
                uHardness: { value: cfg.brushHardness },
                uAspect: { value: 1 },
                uHalfSegment: { value: 0 },
            },
            blending: THREE.CustomBlending,
            blendEquation: THREE.MinEquation,
            blendSrc: THREE.OneFactor,
            blendDst: THREE.OneFactor,
            depthTest: false,
            depthWrite: false,
            transparent: false,
        });

        this._brushMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this._brushMaterial);
        this._brushScene = new THREE.Scene();
        this._brushScene.add(this._brushMesh);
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
        if (!this._gl || !this._rt || !this._cpuMirror) return;
        const size = this._config.rtSize;
        if (!this._refillTex) {
            this._refillTex = new THREE.DataTexture(
                this._cpuMirror, size, size, THREE.RedFormat, THREE.UnsignedByteType,
            );
            this._refillTex.minFilter = THREE.LinearFilter;
            this._refillTex.magFilter = THREE.LinearFilter;
            this._refillTex.generateMipmaps = false;
        } else {
            this._refillTex.image.data = this._cpuMirror;
        }
        this._refillTex.needsUpdate = true;
        this._gl.copyTextureToTexture(this._refillTex, this._rt.texture);
    }

    // RT를 흰색(full snow)으로 clear
    private _clearRT(): void {
        if (!this._gl || !this._rt) return;
        const prevTarget = this._gl.getRenderTarget();
        const prevClear = new THREE.Color();
        this._gl.getClearColor(prevClear);
        const prevAlpha = this._gl.getClearAlpha();

        this._gl.setRenderTarget(this._rt);
        this._gl.setClearColor(0xffffff, 1);
        this._gl.clear(true, false, false);
        if (this._impactRt) {
            this._gl.setRenderTarget(this._impactRt);
            this._gl.clear(true, false, false);
        }

        this._gl.setRenderTarget(prevTarget);
        this._gl.setClearColor(prevClear, prevAlpha);
    }

    // 두 월드 좌표 사이를 부드러운 원형 brush로 carve (GPU + CPU + chunk store)
    stampTrail(fromWorld: THREE.Vector3, toWorld: THREE.Vector3, radius: number): void {
        if (!this._initialized || !this._gl || !this._snowCam || !this._brushMesh
            || !this._brushScene || !this._brushMaterial) return;
        if (radius <= 0) return;

        const segmentLength = fromWorld.distanceTo(toWorld);
        const totalLength = segmentLength + radius * 2;
        const midpoint = this._tmpV1.lerpVectors(fromWorld, toWorld, 0.5);
        const sphereUp = this._tmpV2.copy(midpoint).sub(PLANET_CENTER).normalize();
        const tangent = this._tmpV3.subVectors(toWorld, fromWorld)
            .addScaledVector(sphereUp, -sphereUp.dot(this._tmpV3));
        if (tangent.lengthSq() < 1e-8) tangent.copy(this.snowCamRightUniform.value);
        else tangent.normalize();
        const bitangent = this._tmpV4.crossVectors(sphereUp, tangent).normalize();

        const prevTarget = this._gl.getRenderTarget();
        this._gl.setRenderTarget(this._rt);

        this._brushMesh.position.copy(midpoint);
        this._tmpMatrix.makeBasis(tangent, bitangent, sphereUp);
        this._brushMesh.quaternion.setFromRotationMatrix(this._tmpMatrix);
        this._brushMesh.scale.set(totalLength, radius * 2, 1);
        this._brushMesh.updateMatrixWorld(true);
        this._brushMaterial.uniforms.uAspect.value = totalLength / (radius * 2);
        this._brushMaterial.uniforms.uHalfSegment.value = segmentLength / (radius * 2);
        this._gl.render(this._brushScene, this._snowCam);

        this._gl.setRenderTarget(prevTarget);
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

        // 영구 저장소(chunk store)에도 동일 carve 적용 (GPU와 동일한 sharp brush)
        SnowChunkStore.stampLine(
            fromWorld.x, fromWorld.y, fromWorld.z,
            toWorld.x, toWorld.y, toWorld.z,
            radius,
            this._config.trailSubdivisionRatio,
            this._config.brushHardness,
        );
    }

    clearSnowArea(centerWorld: THREE.Vector3, radius: number): void {
        if (!this._initialized || !this._gl || !this._rt || !this._cpuMirror) return;
        this.update(centerWorld);
        const clearRadius = radius * 1.35;
        this._clearSnowCpu(centerWorld, clearRadius);
        SnowChunkStore.restorePoint(centerWorld.x, centerWorld.y, centerWorld.z, clearRadius);

        const size = this._config.rtSize;
        const tex = new THREE.DataTexture(
            this._cpuMirror, size, size, THREE.RedFormat, THREE.UnsignedByteType,
        );
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        tex.needsUpdate = true;
        this._gl.copyTextureToTexture(tex, this._rt.texture);
        tex.dispose();
    }

    private _clearSnowCpu(worldPos: THREE.Vector3, radius: number): void {
        this._clearMirror(this._cpuMirror, worldPos, radius);
    }

    private _clearMirror(mirror: Uint8Array | null, worldPos: THREE.Vector3, radius: number): void {
        if (!mirror) return;
        const cfg = this._config;
        const size = cfg.rtSize;
        const ndc = this._tmpV3.copy(worldPos).applyMatrix4(this.snowCamVPUniform.value);
        const cx = (ndc.x * 0.5 + 0.5) * size;
        const cy = (ndc.y * 0.5 + 0.5) * size;
        const pxRadius = (radius / cfg.orthoHalfSize) * (size * 0.5);
        if (pxRadius < 0.5) return;

        const rSq = pxRadius * pxRadius;
        const xMin = Math.max(0, Math.floor(cx - pxRadius));
        const xMax = Math.min(size - 1, Math.ceil(cx + pxRadius));
        const yMin = Math.max(0, Math.floor(cy - pxRadius));
        const yMax = Math.min(size - 1, Math.ceil(cy + pxRadius));

        for (let y = yMin; y <= yMax; y++) {
            const dy = y + 0.5 - cy;
            for (let x = xMin; x <= xMax; x++) {
                const dx = x + 0.5 - cx;
                if (dx * dx + dy * dy <= rSq) {
                    mirror[y * size + x] = 255;
                }
            }
        }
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

    // Releases GPU resources (RT, brush material/mesh) and resets internal state
    dispose(): void {
        this._rt?.dispose();
        this._impactRt?.dispose();
        this._refillTex?.dispose();
        this._brushMaterial?.dispose();
        this._brushMesh?.geometry.dispose();
        this._rt = null;
        this._impactRt = null;
        this._brushMaterial = null;
        this._brushMesh = null;
        this._brushScene = null;
        this._snowCam = null;
        this._pendingSnowCam = null;
        this._cpuMirror = null;
        this._impactCpuMirror = null;
        this._pendingCpuMirror = null;
        this._refillTex = null;
        this._pendingRefillRow = -1;
        this._snowCamCentered = false;
        this._initialized = false;
    }
}

export const SnowDepthField = new SnowDepthFieldImpl();
