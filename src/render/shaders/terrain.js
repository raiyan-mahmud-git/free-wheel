// ---------- SHADER: TERRAIN (Procedural grain, sculpted asphalt/lines, gravel, snow, bridges, headlamp) ----------
export const terrainVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
// aData: x = dRoad, y = dTrail, z = rawH, w = tempBias
layout(location=2) in vec4 aData;
// aRoadCoord: unwrapped warped coords (wx, wz, twx, twz)
layout(location=3) in vec4 aRoadCoord;
uniform mat4 uVP;
out vec3 vPos;
out vec3 vNorm;
out vec4 vData;
out vec4 vRoadCoord;
void main() {
  vPos = aPos;
  vNorm = aNorm;
  vData = aData;
  vRoadCoord = aRoadCoord;
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

export const terrainFS = `#version 300 es
precision highp float;
in vec3 vPos;
in vec3 vNorm;
in vec4 vData;
in vec4 vRoadCoord;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uHorizonColor;
uniform float uFogDensity;
uniform float uLightOn;
uniform vec3 uLightPos;
uniform vec3 uLightDir;
uniform float uTime;

out vec4 fragColor;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1, 0)), f.x),
    mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x),
    f.y
  );
}

void main() {
  vec3 N = normalize(vNorm);
  vec3 V = normalize(uCamPos - vPos);
  // Compute exact road & trail distances per pixel from smooth unwrapped warped coords
  const float ROAD_PERIOD = 360.0;
  const float TRAIL_PERIOD = 180.0;
  float gx = mod(vRoadCoord.x + ROAD_PERIOD * 0.5, ROAD_PERIOD) - ROAD_PERIOD * 0.5;
  float gz = mod(vRoadCoord.y + ROAD_PERIOD * 0.5, ROAD_PERIOD) - ROAD_PERIOD * 0.5;
  float absGx = abs(gx);
  float absGz = abs(gz);
  float dRoad = min(absGx, absGz);
  bool isNS = absGx < absGz;
  float roadAlong = isNS ? vRoadCoord.y : vRoadCoord.x;

  float tgx = mod(vRoadCoord.z + TRAIL_PERIOD * 0.5, TRAIL_PERIOD) - TRAIL_PERIOD * 0.5;
  float tgz = mod(vRoadCoord.w + TRAIL_PERIOD * 0.5, TRAIL_PERIOD) - TRAIL_PERIOD * 0.5;
  float dTrail = min(abs(tgx), abs(tgz));

  float rawH = vData.z;
  float tempBias = vData.w;
  float h = vPos.y;
  float slope = 1.0 - clamp(N.y, 0.0, 1.0);

  // World-space multi-scale procedural surface noise (zero flat plastic look!)
  float nFine = vnoise(vPos.xz * 0.9);
  float nMed = vnoise(vPos.xz * 0.16);
  float nMacro = vnoise(vPos.xz * 0.025);

  // Base meadow/biome grass
  vec3 lushGrass = mix(vec3(0.24, 0.44, 0.18), vec3(0.36, 0.56, 0.22), nMacro * 0.7 + nMed * 0.3);
  vec3 autumnGrass = mix(vec3(0.45, 0.42, 0.18), vec3(0.58, 0.40, 0.17), nMed);
  vec3 baseCol = mix(lushGrass, autumnGrass, smoothstep(0.18, 0.52, tempBias) * 0.55);

  // Subtle wildflower & grass blade tint variation
  baseCol *= 0.86 + 0.28 * (nFine * 0.5 + nMed * 0.5);

  // High-altitude alpine tundra -> snow
  float tundra = smoothstep(32.0, 48.0, h);
  baseCol = mix(baseCol, vec3(0.38, 0.42, 0.32) * (0.9 + 0.2 * nFine), tundra * 0.65);

  // Rocky cliffs on steeper slopes
  vec3 rockCol = mix(vec3(0.36, 0.35, 0.34), vec3(0.48, 0.46, 0.43), nFine * 0.6 + nMed * 0.4);
  baseCol = mix(baseCol, rockCol, smoothstep(0.15, 0.34, slope));

  // Alpine snow caps
  float snowMask = smoothstep(50.0, 62.0, h - nMed * 4.0) * (1.0 - smoothstep(0.28, 0.52, slope));
  vec3 snowCol = vec3(0.88, 0.92, 0.96) * (0.95 + 0.07 * nFine);
  baseCol = mix(baseCol, snowCol, snowMask);

  // Sandy coastal beaches & shallow lake bed
  float sandMask = 1.0 - smoothstep(0.6, 2.8, h + nMed * 0.7);
  vec3 sandCol = mix(vec3(0.76, 0.68, 0.48), vec3(0.62, 0.54, 0.38), smoothstep(0.0, -0.8, h));
  sandCol *= 0.92 + 0.16 * nFine;
  baseCol = mix(baseCol, sandCol, sandMask);

  // Subtle dirt shoulder along gravel trail
  float specStr = 0.04;
  float specPow = 16.0;
  float trailMask = 1.0 - smoothstep(2.0, 2.85, dTrail);
  if (trailMask > 0.01) {
    vec3 gravelCol = mix(vec3(0.56, 0.46, 0.34), vec3(0.46, 0.38, 0.28), nFine * 0.7 + nMed * 0.3);
    // Faint tire-track twin ruts down the trail
    float rut = exp(-pow((dTrail - 0.85) * 2.2, 2.0));
    gravelCol *= 1.0 - rut * 0.12;
    baseCol = mix(baseCol, gravelCol, trailMask);
  }

  // Sculpted paved asphalt road with edge markings, dashed center line & timber bridges!
  float roadMask = 1.0 - smoothstep(4.25, 4.7, dRoad);
  float shoulderMask = (1.0 - smoothstep(4.4, 6.2, dRoad)) * (1.0 - roadMask);
  baseCol = mix(baseCol, vec3(0.52, 0.46, 0.37) * (0.9 + 0.18 * nFine), shoulderMask * 0.65);

  if (roadMask > 0.01) {
    bool isBridge = rawH < 0.35;
    if (isBridge) {
      // Wooden plank bridge deck with subtle plank seam lines perpendicular to road
      float plank = sin(roadAlong * 5.2);
      float seam = smoothstep(0.92, 0.99, abs(plank));
      vec3 wood = mix(vec3(0.46, 0.32, 0.20), vec3(0.38, 0.26, 0.16), nFine * 0.6 + seam * 0.4);
      // Edge curb planks
      float curb = smoothstep(3.85, 4.15, dRoad);
      wood = mix(wood, vec3(0.58, 0.44, 0.29), curb * 0.65);
      baseCol = mix(baseCol, wood, roadMask);
      specStr = 0.08;
    } else {
      // Crisp sunlit asphalt with fine aggregate grain
      float grain = vnoise(vPos.xz * 4.5);
      vec3 asphalt = mix(vec3(0.18, 0.19, 0.21), vec3(0.24, 0.25, 0.27), grain * 0.65 + nMed * 0.35);
      // Crisp white edge lines
      float edgeLine = smoothstep(0.14, 0.04, abs(dRoad - 3.85));
      // Smooth anti-aliased dashed yellow center line based on distance along the road
      float dashWave = sin(roadAlong * 0.62);
      float dash = smoothstep(0.05, 0.25, dashWave);
      float centerLine = smoothstep(0.12, 0.03, dRoad) * dash;
      asphalt = mix(asphalt, vec3(0.90, 0.90, 0.88), edgeLine * 0.88);
      asphalt = mix(asphalt, vec3(0.93, 0.74, 0.24), centerLine * 0.84);
      baseCol = mix(baseCol, asphalt, roadMask);
      specStr = 0.18;
      specPow = 36.0;
    }
  }

  // Lighting: directional sun + hemisphere sky/ground ambient + subtle specular
  vec3 L = normalize(uSunDir);
  float ndl = max(dot(N, L), 0.0);
  // Soft wrapped diffuse for lush rolling hills readability
  float hemi = 0.5 + 0.5 * N.y;
  vec3 ambient = uAmbient * mix(0.62, 1.12, hemi);
  vec3 diff = uSunColor * ndl;
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), specPow) * specStr * smoothstep(0.0, 0.2, ndl);

  vec3 col = baseCol * (ambient + diff) + uSunColor * spec;

  // Dynamic handlebar LED headlamp cone illuminating road ahead!
  if (uLightOn > 0.01) {
    vec3 toFrag = vPos - uLightPos;
    float d = length(toFrag);
    if (d < 52.0 && d > 0.1) {
      vec3 dirF = toFrag / d;
      float cone = smoothstep(0.74, 0.96, dot(dirF, normalize(uLightDir)));
      float atten = 1.0 / (1.0 + d * d * 0.0085);
      float lamp = cone * atten * max(dot(N, -dirF), 0.2) * 2.5 * uLightOn;
      col += baseCol * vec3(1.0, 0.94, 0.78) * lamp;
    }
  }

  // Atmospheric distance fog matched seamlessly to sky horizon
  float dist = length(uCamPos - vPos);
  float fogF = 1.0 - exp(-pow(dist * uFogDensity, 1.65));
  col = mix(col, uHorizonColor, clamp(fogF, 0.0, 1.0));

  fragColor = vec4(col, 1.0);
}`;
