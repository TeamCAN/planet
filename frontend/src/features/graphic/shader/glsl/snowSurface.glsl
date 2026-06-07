// snow shell vertex displacement shader
// SnowSurfaceMaterial.tsx가 #pragma SNOW_* 섹션을 추출해서 주입

// #pragma SNOW_VERTEX_PARS
attribute float aSnowable;
varying float vSnowable;
varying float vSnowAmount;
uniform sampler2D uSnowDepth;
uniform mat4 uSnowCamVP;
uniform float uMaxSnowHeight;
uniform float uCarveDepth;

// #pragma SNOW_VERTEX_MAIN
{
    vec3 sphereUp = normalize(position);

    // snow cam projection으로 RT UV 계산
    vec3 sWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
    vec4 sSnowClip = uSnowCamVP * vec4(sWorldPos, 1.0);
    vec2 sSnowUv = sSnowClip.xy / sSnowClip.w * 0.5 + 0.5;
    float sInside = step(0.0, sSnowUv.x) * step(sSnowUv.x, 1.0)
                  * step(0.0, sSnowUv.y) * step(sSnowUv.y, 1.0);
    float sDepth = mix(1.0, texture2D(uSnowDepth, sSnowUv).r, sInside);

    vSnowable = aSnowable;
    vSnowAmount = clamp(sDepth, 0.0, 1.0) * aSnowable;

    // 완전 carve 시 = maxHeight(시각 두께) + carveDepth(행성 아래로)
    transformed -= sphereUp * (1.0 - vSnowAmount) * (uMaxSnowHeight + uCarveDepth);
}

// #pragma SNOW_FRAGMENT_PARS
varying float vSnowable;
varying float vSnowAmount;
uniform vec3 uSnowColor;

// #pragma SNOW_FRAGMENT_MAIN
{
    if (vSnowable < 0.05) discard;
    diffuseColor.rgb = uSnowColor;
}
