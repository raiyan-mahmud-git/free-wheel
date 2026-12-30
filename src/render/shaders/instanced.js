// ---------- SHADER: INSTANCED WORLD PROPS (Trees, Rocks, Cabins, Windmills, Fences, Flowers, Beacons) ----------
export const instVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec3 aCol;
// Per-instance attributes:
layout(location=3) in vec4 aInstPosScale; // xyz = world pos, w = uniform scale
layout(location=4) in vec2 aInstRotSway;  // x = yaw, y = sway amount
layout(location=5) in vec3 aInstTint;     // rgb tint multiplier

uniform mat4 uVP;
uniform float uTime;
uniform float uSpinZ;

out vec3 vPos;
out vec3 vNorm;
out vec3 vCol;
out float vEmissive;

void main() {
  float yaw = aInstRotSway.x;
  float sway = aInstRotSway.y;
  float sc = aInstPosScale.w;

  vec3 lp = aPos;
  vec3 ln = aNorm;
  // Optional Z-axis spin (used by windmill sails so they share world prop lighting & yaw convention)
  if (uSpinZ != 0.0) {
    float cz = cos(uSpinZ), sz = sin(uSpinZ);
    lp.xy = vec2(lp.x * cz - lp.y * sz, lp.x * sz + lp.y * cz);
    ln.xy = vec2(ln.x * cz - ln.y * sz, ln.x * sz + ln.y * cz);
  }
  // Gentle breeze sway on foliage and grass tufts
  if (sway > 0.0 && lp.y > 0.2) {
    float phase = uTime * 1.7 + aInstPosScale.x * 0.17 + aInstPosScale.z * 0.13;
    float amt = smoothstep(0.2, 3.0, lp.y) * sway;
    lp.x += sin(phase) * amt;
    lp.z += cos(phase * 0.85) * amt * 0.65;
  }

  float cy = cos(yaw), sy = sin(yaw);
  vec3 wp = vec3(lp.x * cy - lp.z * sy, lp.y, lp.x * sy + lp.z * cy) * sc + aInstPosScale.xyz;
  vec3 wn = vec3(ln.x * cy - ln.z * sy, ln.y, ln.x * sy + ln.z * cy);

  vPos = wp;
  vNorm = wn;
  // Negative tint.r sentinel marks glowing lantern/window/beacon faces cleanly
  vEmissive = step(1.5, max(aCol.r, max(aCol.g, aCol.b)));
  vCol = aCol * aInstTint;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

export const instFS = `#version 300 es
precision highp float;
in vec3 vPos;
in vec3 vNorm;
in vec3 vCol;
in float vEmissive;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uHorizonColor;
uniform float uFogDensity;
uniform float uNight;
uniform float uLightOn;
uniform vec3 uLightPos;
uniform vec3 uLightDir;

out vec4 fragColor;
void main() {
  vec3 col;
  if (vEmissive > 0.5) {
    col = clamp(vCol * 0.6, 0.0, 2.0) * (0.4 + 1.15 * uNight + 0.35);
  } else {
    vec3 N = normalize(vNorm);
    vec3 L = normalize(uSunDir);
    float ndl = max(dot(N, L), 0.0);
    float hemi = 0.5 + 0.5 * N.y;
    col = vCol * (uAmbient * mix(0.65, 1.12, hemi) + uSunColor * ndl * 0.96);

    if (uLightOn > 0.01) {
      vec3 toFrag = vPos - uLightPos;
      float d = length(toFrag);
      if (d < 46.0 && d > 0.1) {
        vec3 dirF = toFrag / d;
        float cone = smoothstep(0.75, 0.96, dot(dirF, normalize(uLightDir)));
        float atten = 1.0 / (1.0 + d * d * 0.009);
        col += vCol * vec3(1.0, 0.93, 0.76) * cone * atten * 2.2 * uLightOn;
      }
    }
  }
  float dist = length(uCamPos - vPos);
  float fogF = 1.0 - exp(-pow(dist * uFogDensity, 1.65));
  col = mix(col, uHorizonColor, clamp(fogF, 0.0, 1.0));
  fragColor = vec4(col, 1.0);
}`;
