// ---------- SHADER: BICYCLE COCKPIT (Metallic/rubber shading + optional live canvas texture) ----------
export const bikeVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec3 aCol;
layout(location=3) in vec2 aUV;
layout(location=4) in float aRough; // 0 = brushed metal, 1 = matte rubber

uniform mat4 uMVP;
uniform mat4 uModel;
out vec3 vPos;
out vec3 vNorm;
out vec3 vCol;
out vec2 vUV;
out float vRough;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vPos = wp.xyz;
  vNorm = mat3(uModel) * aNorm;
  vCol = aCol;
  vUV = aUV;
  vRough = aRough;
  gl_Position = uMVP * vec4(aPos, 1.0);
}`;

export const bikeFS = `#version 300 es
precision highp float;
in vec3 vPos;
in vec3 vNorm;
in vec3 vCol;
in vec2 vUV;
in float vRough;

uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform sampler2D uTex;
uniform float uUseTex;
uniform float uNight;

out vec4 fragColor;
void main() {
  if (uUseTex > 0.5) {
    vec3 screenCol = texture(uTex, vUV).rgb;
    fragColor = vec4(screenCol * mix(1.05, 0.92, uNight), 1.0);
    return;
  }
  vec3 N = normalize(vNorm);
  vec3 V = normalize(-vPos); // camera sits at origin in cockpit pass
  vec3 L = normalize(uSunDir);
  float ndl = max(dot(N, L), 0.0);
  float hemi = 0.5 + 0.5 * N.y;

  // Metallic vs matte rubber response
  float specPow = mix(58.0, 12.0, vRough);
  float specAmt = mix(0.75, 0.08, vRough);
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), specPow) * specAmt;
  // Soft top-down sky rim light so cockpit always reads crisply
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.28 * (1.0 - vRough * 0.65);

  vec3 amb = uAmbient * mix(0.68, 1.25, hemi) + vec3(0.08, 0.1, 0.12);
  vec3 col = vCol * (amb + uSunColor * ndl * 0.92) + (uSunColor * spec + vec3(0.85, 0.92, 1.0) * rim);
  fragColor = vec4(col, 1.0);
}`;
