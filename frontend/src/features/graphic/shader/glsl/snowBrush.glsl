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
uniform float uAspect;
uniform float uHalfSegment;
void main() {
    vec2 p = (vBrushUv - vec2(0.5)) * vec2(uAspect * 2.0, 2.0);
    vec2 nearest = vec2(clamp(p.x, -uHalfSegment, uHalfSegment), 0.0);
    float dist = length(p - nearest);
    float erase = smoothstep(uHardness, 1.0, dist);
    gl_FragColor = vec4(erase, 0.0, 0.0, 1.0);
}
