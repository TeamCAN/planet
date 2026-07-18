uniform float uPlayerSpeed;
uniform float uTime;
uniform float uEffectStrength;

const float DASH_SPEED_THRESHOLD = 10.0;
const float DASH_SPEED_FULL_EFFECT = 22.0;
const vec3 LINE_COLOR = vec3(0.72, 0.92, 1.0);

float hash(float value) {
  return fract(sin(value * 127.1) * 43758.5453);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float speedStrength = smoothstep(
    DASH_SPEED_THRESHOLD,
    DASH_SPEED_FULL_EFFECT,
    uPlayerSpeed
  );

  vec2 centeredUv = uv - vec2(0.5);
  centeredUv.x *= aspect;

  float radius = length(centeredUv);
  float angle = atan(centeredUv.y, centeredUv.x);
  vec2 direction = abs(normalize(centeredUv + vec2(0.00001)));
  float boundaryRadius = min(
    (0.5 * aspect) / max(direction.x, 0.00001),
    0.5 / max(direction.y, 0.00001)
  );
  float normalizedRadius = radius / boundaryRadius;

  float angularCoordinate = (angle + 3.14159265) / 6.2831853 * 144.0;
  float lineIndex = floor(angularCoordinate);
  float distanceFromLine = abs(fract(angularCoordinate) - 0.5);
  float lineNoise = hash(lineIndex);
  float nextLineNoise = hash(lineIndex + 19.0);
  float thinLine = 1.0 - smoothstep(0.015, 0.10, distanceFromLine);
  float lineShape = pow(lineNoise, 5.0) * thinLine;

  float radialPulse = 0.55 + 0.45 * sin(
    radius * 42.0 - uTime * (13.0 + nextLineNoise * 9.0)
  );
  radialPulse = smoothstep(0.15, 1.0, radialPulse);

  float outerMask = smoothstep(0.80, 0.94, normalizedRadius);
  float edgeFade = 1.0 - smoothstep(0.98, 1.02, normalizedRadius);
  float alpha =
    lineShape *
    radialPulse *
    outerMask *
    edgeFade *
    speedStrength *
    uEffectStrength *
    0.15;
  alpha = clamp(alpha, 0.0, 1.0);

  outputColor = vec4(LINE_COLOR * (1.2 + lineNoise) * alpha, 1.0);
}
