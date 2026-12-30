// ---------- SHADER: SKY DOME (Rayleigh/Mie + Moving Clouds + Stars + Moon) ----------
export const skyVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uViewRot;
uniform mat4 uProj;
out vec3 vDir;
void main() {
  vDir = aPos;
  vec4 p = uProj * uViewRot * vec4(aPos, 1.0);
  gl_Position = p.xyww;
}`;

export const skyFS = `#version 300 es
precision highp float;
in vec3 vDir;
uniform vec3 uSunDir;
uniform vec3 uZenithColor;
uniform vec3 uHorizonColor;
uniform vec3 uSunColor;
uniform float uNight;
uniform float uTime;
out vec4 fragColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1, 0)), f.x),
    mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = r * p * 2.04;
    a *= 0.5;
  }
  return s;
}

void main() {
  vec3 dir = normalize(vDir);
  float h = clamp(dir.y, -0.2, 1.0);
  float grad = pow(clamp(h, 0.0, 1.0), 0.52);
  vec3 col = mix(uHorizonColor, uZenithColor, grad);

  // Subtle below-horizon blend
  if (h < 0.0) {
    col = mix(uHorizonColor, uHorizonColor * 0.62, clamp(-h * 4.0, 0.0, 1.0));
  }

  // Sun scattering glow & crisp disk
  float sunDot = dot(dir, normalize(uSunDir));
  float mie = pow(max(sunDot, 0.0), 8.0) * 0.35 + pow(max(sunDot, 0.0), 64.0) * 0.55;
  float disk = smoothstep(0.9991, 0.9996, sunDot);
  col += uSunColor * (mie * (1.0 - uNight * 0.7) + disk * 2.4 * (1.0 - uNight));

  // Moon at night
  if (uNight > 0.05) {
    vec3 moonDir = normalize(-uSunDir);
    float mDot = dot(dir, moonDir);
    float moonGlow = pow(max(mDot, 0.0), 22.0) * 0.25 * uNight;
    float moonDisk = smoothstep(0.9992, 0.9995, mDot) * uNight;
    col += vec3(0.75, 0.84, 1.0) * (moonGlow + moonDisk * 1.4);

    // Crisp twinkling starfield
    if (dir.y > 0.03) {
      vec2 sp = floor(dir.xz / (dir.y + 0.12) * 190.0);
      float st = hash(sp);
      if (st > 0.9965) {
        float tw = 0.6 + 0.4 * sin(uTime * 2.5 + st * 400.0);
        col += vec3(0.9, 0.94, 1.0) * smoothstep(0.03, 0.25, dir.y) * tw * uNight * 1.1;
      }
    }
  }

  // Crisp drifting cumulus clouds against vivid sky
  if (dir.y > 0.015) {
    vec2 cuv = dir.xz / (dir.y + 0.26) * 1.45 + vec2(uTime * 0.0085, uTime * 0.003);
    float c1 = fbm(cuv);
    float c2 = fbm(cuv * 2.4 - vec2(uTime * 0.004, 0.0));
    float density = c1 * 0.72 + c2 * 0.28;
    float cloud = smoothstep(0.49, 0.67, density);
    cloud *= smoothstep(0.015, 0.16, dir.y);
    vec3 cloudLit = mix(vec3(1.0, 1.0, 1.0), uSunColor * 1.18, 0.26 + 0.42 * max(sunDot, 0.0));
    vec3 cloudShade = mix(uZenithColor * 0.65 + vec3(0.32), uHorizonColor * 0.85, 0.35);
    if (uNight > 0.1) {
      cloudLit = mix(cloudLit, vec3(0.20, 0.25, 0.35), uNight);
      cloudShade = mix(cloudShade, vec3(0.06, 0.09, 0.15), uNight);
    }
    vec3 cCol = mix(cloudShade, cloudLit, smoothstep(0.42, 0.68, c2));
    col = mix(col, cCol, cloud * 0.90);
  }

  fragColor = vec4(col, 1.0);
}`;
