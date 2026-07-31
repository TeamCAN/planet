// #pragma TERRAIN_BIOME_VERTEX_PARS
attribute vec4 biomeWeights;
varying vec4 vBiomeWeights;

// #pragma TERRAIN_BIOME_VERTEX_MAIN
vBiomeWeights = biomeWeights;

// #pragma TERRAIN_BIOME_FRAGMENT_PARS
varying vec4 vBiomeWeights;
uniform vec3 uBiomeSnowColor;
uniform vec3 uBiomeRockColor;
uniform vec3 uBiomeUnderwaterColor;

// #pragma TERRAIN_BIOME_FRAGMENT_COLOR
vec4 terrainBiomeWeights = max(vBiomeWeights, vec4(0.0));
vec4 terrainBiomeSelection = vec4(0.0);
if (
  terrainBiomeWeights.x >= terrainBiomeWeights.y
  && terrainBiomeWeights.x >= terrainBiomeWeights.z
  && terrainBiomeWeights.x >= terrainBiomeWeights.w
) {
  terrainBiomeSelection.x = 1.0;
} else if (
  terrainBiomeWeights.y >= terrainBiomeWeights.z
  && terrainBiomeWeights.y >= terrainBiomeWeights.w
) {
  terrainBiomeSelection.y = 1.0;
} else if (terrainBiomeWeights.z >= terrainBiomeWeights.w) {
  terrainBiomeSelection.z = 1.0;
} else {
  terrainBiomeSelection.w = 1.0;
}

diffuseColor.rgb =
  terrainBiomeSelection.x * uBiomeSnowColor
  + terrainBiomeSelection.y * uBiomeRockColor
  + terrainBiomeSelection.z * uBiomeSnowColor
  + terrainBiomeSelection.w * uBiomeUnderwaterColor;
