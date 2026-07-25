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

void main() {
    vec2 screenUV = (vUvProj.xy / vUvProj.w) * 0.5 + 0.5;

    float rawDepth = texture2D(tDepth, screenUV).r;
    float hasSceneDepth = 1.0 - step(0.999999, rawDepth);
    vec3 sceneWorldPosition = getSceneWorldPosition(screenUV, rawDepth);
    float waterRadius = length(vWorldPosition - uPlanetCenter);
    float sceneRadius = length(sceneWorldPosition - uPlanetCenter);
    float radialDepth = waterRadius - sceneRadius;
    float hasSubmergedSurface = step(0.0001, radialDepth) * hasSceneDepth;
    // 카메라 각도와 무관하도록 행성 중심 기준의 반지름 차이를 수심으로 사용
    float depthDiff = max(radialDepth, 0.0) * uDepthEnabled * hasSubmergedSurface;
    
    float falloff = 25.0; 
    float foam = exp(-pow(max(depthDiff, 0.0) / uFoamThickness, 2.0) * falloff);
    foam = smoothstep(0.01, 0.99, foam);
    // 깊이 버퍼가 비어 있는 허공에는 거품을 표시하지 않음
    foam *= uDepthEnabled * hasSubmergedSurface;

    // 메인 조명
    vec3 N = normalize(vNormal);
    vec3 L = normalize(uLightDirection);
    float diffuse = max(dot(N, L), 0.0);

    // 수심이 깊어질수록 밝은 표면색에서 짙은 심해색으로 전환
    float depthColorFactor = smoothstep(0.0, uDepthColorDistance, max(depthDiff, 0.0));
    vec3 waterColor = mix(uColor, uDeepColor, depthColorFactor);
    vec3 lighting = uLightColor * diffuse * 0.5 * uLightIntensity;
    vec3 surfaceColor = mix(waterColor, uFoamColor, foam);
    vec3 finalColor = surfaceColor * lighting;
    
    gl_FragColor = vec4(finalColor, 0.98);
}
#endif
