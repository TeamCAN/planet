// snow depth RT에 부드러운 원형 brush stamp
// SnowDepthField.ts가 #pragma BRUSH_* 섹션을 추출

// #pragma BRUSH_VERTEX
varying vec2 vBrushUv;
void main() {
    vBrushUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}

// #pragma BRUSH_FRAGMENT
varying vec2 vBrushUv;
uniform float uHardness;
void main() {
    // 중심 0, 가장자리 1
    vec2 d = vBrushUv - vec2(0.5);
    float dist = length(d) * 2.0;
    float erase = smoothstep(uHardness, 1.0, dist);
    gl_FragColor = vec4(erase, 0.0, 0.0, 1.0);
}
