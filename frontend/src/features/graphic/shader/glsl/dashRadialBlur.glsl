uniform float uPlayerSpeed;
uniform float uEffectStrength;

const float RADIAL_BLUR_SPEED_THRESHOLD = 10.0;
const float RADIAL_BLUR_SPEED_FULL_EFFECT = 22.0;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float speedStrength = smoothstep(
    RADIAL_BLUR_SPEED_THRESHOLD,
    RADIAL_BLUR_SPEED_FULL_EFFECT,
    uPlayerSpeed
  ) * uEffectStrength;

  vec2 fromCenter = uv - vec2(0.5);
  float radius = length(fromCenter * vec2(aspect, 1.0));
  float outerMask = smoothstep(0.12, 0.22, radius);
  vec2 sampleStep = fromCenter * speedStrength * outerMask * 0.018;

  vec4 blurredColor = inputColor * 0.22;
  blurredColor += texture2D(inputBuffer, uv - sampleStep * 0.35) * 0.20;
  blurredColor += texture2D(inputBuffer, uv - sampleStep * 0.75) * 0.18;
  blurredColor += texture2D(inputBuffer, uv - sampleStep * 1.20) * 0.16;
  blurredColor += texture2D(inputBuffer, uv - sampleStep * 1.70) * 0.13;
  blurredColor += texture2D(inputBuffer, uv - sampleStep * 2.25) * 0.11;

  float blurAmount = speedStrength * outerMask * 0.88;
  outputColor = mix(inputColor, blurredColor, blurAmount);
}
