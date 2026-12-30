// ---------- SHADER: ANIMATED WATER (Fresnel, ripples, sun glints, shore depth tint) ----------
export const waterVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uVP;
uniform float uTime;
out vec3 vPos;
void main() {
  vec3 p = aPos;
  p.y += sin(p.x * 0.18 + uTime * 1.4) * 0.06 + cos(p.z * 0.14 - uTime * 1.1) * 0.05;
  vPos = p;
  gl_Position = uVP * vec4(p, 1.0);
}`;

export const waterFS = `#version 300 es
precision highp float;
in vec3 vPos;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uZenithColor;
uniform vec3 uHorizonColor;
uniform float uFogDensity;
uniform float uTime;
out vec4 fragColor;

float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float wNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(wHash(i), wHash(i + vec2(1,0)), f.x),
    mix(wHash(i + vec2(0,1)), wHash(i + vec2(1,1)), f.x),
    f.y
  );
}

void main() {
  vec3 V = normalize(uCamPos - vPos);
  vec2 uv = vPos.xz * 0.35;
  float r1 = wNoise(uv + vec2(uTime * 0.28, uTime * 0.12));
  float r2 = wNoise(uv * 1.7 - vec2(uTime * 0.19, -uTime * 0.24));
  vec3 N = normalize(vec3((r1 - 0.5) * 0.16 + (r2 - 0.5) * 0.12, 1.0, (r2 - 0.5) * 0.16 - (r1 - 0.5) * 0.12));

  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
  vec3 deepCol = vec3(0.05, 0.22, 0.32);
  vec3 skyRefl = mix(uHorizonColor, uZenithColor, 0.38);
  vec3 col = mix(deepCol, skyRefl, clamp(fresnel * 0.85 + 0.18, 0.0, 0.92));

  // Sparkle sun glint
  vec3 H = normalize(normalize(uSunDir) + V);
  float glint = pow(max(dot(N, H), 0.0), 140.0);
  col += uSunColor * glint * 1.8;

  // Soft atmospheric fog
  float dist = length(uCamPos - vPos);
  float fogF = 1.0 - exp(-pow(dist * uFogDensity, 1.65));
  col = mix(col, uHorizonColor, clamp(fogF, 0.0, 1.0));

  fragColor = vec4(col, mix(0.76, 0.94, fresnel));
}`;
