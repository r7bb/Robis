/**
 * The dot field's shaders (`dot-field.tsx`).
 *
 * Each point is one dot of the page's grid, placed in CSS pixels. Bands of
 * light run down the field like water over a fall: still at the top, where
 * the field meets the rest of the page's dots, and livelier towards the
 * bottom, where a cresting dot swells, slips a little lower and takes the
 * crest colour. The pointer stirs the dots around it.
 *
 * Night and day are both drawn at once: below the horizon (`uHorizon`, the
 * soft band where day has reached, up from the bottom) a dot takes the day
 * tone, above it the night one, so the field turns as the ground under it
 * does.
 *
 * Squares are written out by hand rather than with `pow`, which is
 * undefined for a negative base in GLSL and blanks the field on some
 * drivers.
 */

export const DOT_VERTEX = `
attribute vec2 aDot;
uniform vec2 uSize;
uniform float uTime;
uniform float uDpr;
uniform vec2 uFlow;
uniform vec2 uHorizon;
uniform vec2 uPointer;
varying float vGlow;
varying float vDay;

void main() {
  vec2 p = aDot;
  float depth = clamp(p.y / uSize.y, 0.0, 1.0);
  float day = 1.0 - smoothstep(uHorizon.x, uHorizon.y, 1.0 - p.y / uSize.y);
  float flow = mix(uFlow.x, uFlow.y, day);
  float fall = smoothstep(0.18, 1.0, depth) * flow;

  float sway = sin(p.x * 0.011 + uTime * 0.35) * 1.8;
  float a = sin(p.y * 0.042 - uTime * 2.1 + sway) * 0.5 + 0.5;
  float b = sin(p.y * 0.019 - uTime * 1.2 + p.x * 0.005) * 0.5 + 0.5;
  float h = a * 0.65 + b * 0.35;
  float crest = h * h * h * fall;

  vec2 d = (p - uPointer) / 150.0;
  float stir = exp(-dot(d, d)) * max(flow, 0.4);
  float glow = clamp(max(crest, stir * 0.85), 0.0, 1.0);

  p.y += glow * 7.0;
  vec2 clip = p / uSize * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  gl_PointSize = (2.6 + glow * 5.5) * uDpr;
  vGlow = glow;
  vDay = day;
}`;

export const DOT_FRAGMENT = `
precision mediump float;
uniform vec3 uInkNight;
uniform vec3 uInkDay;
uniform vec3 uCrestNight;
uniform vec3 uCrestDay;
uniform vec2 uRest;
varying float vGlow;
varying float vDay;

void main() {
  float r = length(gl_PointCoord - 0.5);
  float edge = 1.0 - smoothstep(0.34, 0.5, r);
  vec3 ink = mix(uInkNight, uInkDay, vDay);
  vec3 crest = mix(uCrestNight, uCrestDay, vDay);
  vec3 colour = mix(ink, crest, clamp(vGlow * 1.5, 0.0, 1.0));
  float alpha = edge * mix(mix(uRest.x, uRest.y, vDay), 0.95, vGlow);
  gl_FragColor = vec4(colour * alpha, alpha);
}`;
