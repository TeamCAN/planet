// --- 공통 변수 ---
varying vec2 vUv;
varying vec4 vScreenPosition;
varying vec3 vNormal;
varying vec3 vWorldPosition;

uniform float uTime;
uniform vec3 uColor;
uniform vec3 uDeepColor;
uniform vec3 uFoamColor;
uniform float uDepthColorDistance;
uniform float uDepthColorExponent;
uniform float uWaveSpeed;
uniform float uWaveStrength;
uniform sampler2D tDepth;
uniform float uDepthEnabled;
uniform vec2 uResolution;
uniform float cameraNear;
uniform float cameraFar;
uniform float uFoamThickness;
uniform mat4 uProjectionMatrixInverse;
uniform mat4 uCameraMatrixWorld;
uniform vec3 uPlanetCenter;
uniform vec3 uLightDirection;
uniform vec3 uLightColor;
uniform float uLightIntensity;
varying vec4 vUvProj;

#ifdef VERTEX_SHADER
void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal); 
    
    vec3 pos = position;
    float wave = sin(pos.x * 2.0 + uTime * uWaveSpeed) * cos(pos.z * 2.0 + uTime * uWaveSpeed);
    pos += normal * wave * uWaveStrength;

    vec4 viewPosition = modelViewMatrix * vec4(pos, 1.0);
    vWorldPosition = (modelMatrix * vec4(pos, 1.0)).xyz;
    vScreenPosition = projectionMatrix * viewPosition;
    vUvProj = vScreenPosition;
    gl_Position = vScreenPosition;
}
#endif

#ifdef FRAGMENT_SHADER
vec3 getSceneWorldPosition(vec2 uv, float rawDepth) {
    vec4 clipPosition = vec4(uv * 2.0 - 1.0, rawDepth * 2.0 - 1.0, 1.0);
    vec4 viewPosition = uProjectionMatrixInverse * clipPosition;
    viewPosition /= viewPosition.w;
    return (uCameraMatrixWorld * viewPosition).xyz;
}

float sampleSceneDepth(vec2 uv) {
    vec2 texelSize = 1.0 / max(uResolution, vec2(1.0));
    vec2 pixelPosition = uv * uResolution - 0.5;
    vec2 blend = fract(pixelPosition);
    vec2 baseUv = clamp(
        (floor(pixelPosition) + 0.5) * texelSize,
        texelSize * 0.5,
        vec2(1.0) - texelSize * 0.5
    );
    vec2 nextUv = min(baseUv + texelSize, vec2(1.0) - texelSize * 0.5);

    float depth00 = texture2D(tDepth, baseUv).r;
    float depth10 = texture2D(tDepth, vec2(nextUv.x, baseUv.y)).r;
    float depth01 = texture2D(tDepth, vec2(baseUv.x, nextUv.y)).r;
    float depth11 = texture2D(tDepth, nextUv).r;
    float depth0 = mix(depth00, depth10, blend.x);
    float depth1 = mix(depth01, depth11, blend.x);
    return mix(depth0, depth1, blend.y);
}

float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
}

float valueNoise3D(vec3 p) {
    vec3 cell = floor(p);
    vec3 local = fract(p);
    local = local * local * (3.0 - 2.0 * local);

    float n000 = hash31(cell + vec3(0.0, 0.0, 0.0));
    float n100 = hash31(cell + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(cell + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(cell + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(cell + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(cell + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(cell + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(cell + vec3(1.0, 1.0, 1.0));

    float nx00 = mix(n000, n100, local.x);
    float nx10 = mix(n010, n110, local.x);
    float nx01 = mix(n001, n101, local.x);
    float nx11 = mix(n011, n111, local.x);
    float nxy0 = mix(nx00, nx10, local.y);
    float nxy1 = mix(nx01, nx11, local.y);
    return mix(nxy0, nxy1, local.z);
}

void main() {
    vec2 screenUV = (vUvProj.xy / vUvProj.w) * 0.5 + 0.5;

    // 최근접 깊이 샘플의 계단 현상을 줄이기 위한 수동 이중선형 보간
    float rawDepth = sampleSceneDepth(screenUV);
    float hasSceneDepth = 1.0 - step(0.999999, rawDepth);
    vec3 sceneWorldPosition = getSceneWorldPosition(screenUV, rawDepth);
    float waterRadius = length(vWorldPosition - uPlanetCenter);
    float sceneRadius = length(sceneWorldPosition - uPlanetCenter);
    float radialDepth = waterRadius - sceneRadius;
    float hasSubmergedSurface = step(0.0001, radialDepth) * hasSceneDepth;
    // 카메라 각도와 무관하도록 행성 중심 기준의 반지름 차이를 수심으로 사용
    float depthDiff = max(radialDepth, 0.0) * uDepthEnabled * hasSubmergedSurface;
    
    // 행성 좌표 기반 노이즈로 UV 이음새 없는 해안 거품 생성
    vec3 foamPosition = normalize(vWorldPosition - uPlanetCenter) * waterRadius;
    float coastlineNoise = valueNoise3D(foamPosition * 0.075);
    float detailNoise = valueNoise3D(foamPosition * 0.42 + vec3(19.7, 7.1, 31.3));
    // 해안 바로 옆에서는 노이즈가 foam 시작 수심을 밀어내지 않도록 제한
    float shoreWarpWeight = smoothstep(0.0, 0.75, depthDiff);
    float warpedDepth = depthDiff + (coastlineNoise - 0.5) * 0.9 * shoreWarpWeight;

    // 화면상 해안 바깥 방향으로 이동하도록 위상 진행 방향 반전
    float foamSpacing = 0.35;
    float foamSpeed = 0.12;
    float foamRange = 0.8;
    float flowPhase = fract((warpedDepth + uTime * foamSpeed) / foamSpacing);
    float crestDistance = abs(flowPhase - 0.5) * foamSpacing;
    float antialiasWidth = max(fwidth(warpedDepth), 0.012);

    // 파편 끝으로 갈수록 폭을 줄여 뾰족한 실루엣 형성
    float fragmentNoise = detailNoise * 0.9 + coastlineNoise * 0.1;
    float fragmentEnvelope = smoothstep(0.50, 0.67, fragmentNoise);
    float tipTaper = pow(fragmentEnvelope, 1.6);
    float variableThickness = uFoamThickness * mix(0.04, 1.15, tipTaper);
    float foamBand = 1.0 - smoothstep(
        variableThickness,
        variableThickness + antialiasWidth,
        crestDistance
    );

    // 고주파 노이즈의 봉우리만 남겨 짧고 드문 파편 형태 구성
    float fragments = smoothstep(0.12, 0.28, tipTaper);
    float offshoreFade = 1.0 - smoothstep(foamRange * 0.72, foamRange, depthDiff);
    float shorelineFade = smoothstep(0.002, 0.035, depthDiff);
    float foam = foamBand * fragments * offshoreFade * shorelineFade;
    foam *= uDepthEnabled * hasSubmergedSurface;

    // 메인 조명
    vec3 N = normalize(vNormal);
    vec3 L = normalize(uLightDirection);
    float diffuse = max(dot(N, L), 0.0);

    // 수심이 깊어질수록 밝은 표면색에서 짙은 심해색으로 전환
    float depthColorFactor = pow(
        smoothstep(0.0, uDepthColorDistance, max(depthDiff, 0.0)),
        uDepthColorExponent
    );
    vec3 waterColor = mix(uColor, uDeepColor, depthColorFactor);
    vec3 lighting = uLightColor * diffuse * 0.5 * uLightIntensity;
    vec3 surfaceColor = mix(waterColor, uFoamColor, foam);
    vec3 finalColor = surfaceColor * lighting;
    
    gl_FragColor = vec4(finalColor, 0.98);
}
#endif
