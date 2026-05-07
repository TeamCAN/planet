// --- 공통 변수 ---
varying vec2 vUv;
varying float vDepth;
varying vec4 vScreenPosition;
varying vec3 vNormal; // 💡 추가: 부드러운 Normal 벡터를 Fragment로 넘깁니다.

uniform float uTime;
uniform vec3 uColor;
uniform float uWaveSpeed;
uniform float uWaveStrength;
uniform sampler2D tDepth;
uniform vec2 uResolution;
uniform float cameraNear;
uniform float cameraFar;
uniform float uFoamThickness;
varying vec4 vUvProj;

#ifdef VERTEX_SHADER
void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal); 
    
    vec3 pos = position;
    float wave = sin(pos.x * 2.0 + uTime * uWaveSpeed) * cos(pos.z * 2.0 + uTime * uWaveSpeed);
    pos += normal * wave * uWaveStrength;

    vec4 viewPosition = modelViewMatrix * vec4(pos, 1.0);
    vDepth = -viewPosition.z; 
    vScreenPosition = projectionMatrix * viewPosition;
    vUvProj = vScreenPosition;
    gl_Position = vScreenPosition;
}
#endif

#ifdef FRAGMENT_SHADER
float getLinearDepth(vec2 uv) {
    float rawDepth = texture2D(tDepth, uv).r;
    float z = rawDepth * 2.0 - 1.0;
    return (2.0 * cameraNear * cameraFar) / (cameraFar + cameraNear - z * (cameraFar - cameraNear));
}

void main() {
    vec2 screenUV = (vUvProj.xy / vUvProj.w) * 0.5 + 0.5;

    float sceneDepth = getLinearDepth(screenUV);
    float currentDepth = vDepth;
    float depthDiff = sceneDepth - currentDepth;
    
    float falloff = 25.0; 
    float foam = exp(-pow(max(depthDiff, 0.0) / uFoamThickness, 2.0) * falloff);
    foam = smoothstep(0.01, 0.99, foam);

    if (depthDiff < 0.0) foam = 0.0;

    // 광원
    vec3 N = normalize(vNormal);
    vec3 L = normalize(vec3(0.0, 1.0, 1.0)); 
    float diffuse = max(dot(N, L), 0.0) * 0.5 + 0.4; // 너무 어둡지 않게 보정

    vec3 litWaterColor = uColor * diffuse;
    
    vec3 finalColor = mix(litWaterColor, vec3(1.0), foam);
    
    gl_FragColor = vec4(finalColor, 0.95);
}
#endif