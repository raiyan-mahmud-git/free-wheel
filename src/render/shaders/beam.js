// ---------- SHADER: TRANSLUCENT BEACON / LIGHT SHAFT ----------
export const beamVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uVP;
uniform vec3 uOffset;
uniform vec3 uScale;
out float vH;
void main() {
  vH = aPos.y;
  vec3 wp = aPos * uScale + uOffset;
  gl_Position = uVP * vec4(wp, 1.0);
}`;
export const beamFS = `#version 300 es
precision highp float;
in float vH;
uniform vec3 uColor;
uniform float uAlpha;
out vec4 fragColor;
void main() {
  float fade = pow(1.0 - clamp(vH, 0.0, 1.0), 1.6);
  fragColor = vec4(uColor, fade * uAlpha);
}`;
