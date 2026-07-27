uniform vec3 uOutlineColor;
uniform float uOutlineStrength;
uniform float uOutlineThreshold;
uniform float uOutlineThickness;

float toonLuminance(vec3 color) {
  return dot(color, vec3(0.2126, 0.7152, 0.0722));
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec2 offset = texelSize * uOutlineThickness;
  vec3 left = texture2D(inputBuffer, uv - vec2(offset.x, 0.0)).rgb;
  vec3 right = texture2D(inputBuffer, uv + vec2(offset.x, 0.0)).rgb;
  vec3 down = texture2D(inputBuffer, uv - vec2(0.0, offset.y)).rgb;
  vec3 up = texture2D(inputBuffer, uv + vec2(0.0, offset.y)).rgb;

  float luminanceEdge = abs(toonLuminance(right) - toonLuminance(left))
    + abs(toonLuminance(up) - toonLuminance(down));
  float colorEdge = length(right - left) + length(up - down);
  float edge = max(luminanceEdge, colorEdge * 0.32);
  float mask = smoothstep(uOutlineThreshold, uOutlineThreshold * 1.8, edge)
    * uOutlineStrength;

  outputColor = vec4(mix(inputColor.rgb, uOutlineColor, mask), inputColor.a);
}
