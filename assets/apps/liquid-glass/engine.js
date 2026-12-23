/* ==========================================================================
   Liquid Glass — WebGL2 Real-Time Optical Refraction Engine
   True superellipse SDF, circular-arc bezel refraction, 7-tap anti-banding
   spectral dispersion, 9-tap Gaussian mipmap frosting, dual-axis specular rim,
   2-layer FBO glass-over-glass refraction, and procedural painterly backdrops.
   ========================================================================== */

(function (global) {
  'use strict';

  const FULLSCREEN_VERT = `#version 300 es
out vec2 vUv;
void main() {
  vec2 pos = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vUv = (pos + 1.0) * 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}`;

  /* ---------- Procedural High-Craft Backdrop Shaders ---------- */
  const BACKDROP_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform int uScene;       // 0: ventura, 1: sonoma, 2: prism, 3: aurora, 4: darkStudio, 5: lightPaper
uniform int uPrevScene;
uniform float uTime;
uniform vec2 uRes;
uniform float uDark;      // 0 light, 1 dark
uniform sampler2D uOverlayTex;
uniform float uHasOverlay;
uniform sampler2D uCustomTex;
uniform float uHasCustom;
uniform vec2 uCustomSize;
uniform vec4 uSweep;      // (originU, originV, radiusAspect, strength)
uniform vec3 uSweepColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = m * p * 2.02;
    a *= 0.5;
  }
  return v;
}

vec3 sceneVentura(vec2 uv, float t) {
  // Iconic sculptural silk ribbons in cobalt, coral, tangerine & gold
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uRes.x / max(uRes.y, 1.0);

  // Deep sky to azure base
  vec3 col = mix(vec3(0.04, 0.14, 0.38), vec3(0.09, 0.36, 0.72), smoothstep(-0.85, 0.95, uv.y));
  col = mix(col, vec3(0.18, 0.54, 0.88), smoothstep(0.35, 1.05, uv.y) * 0.65);

  // Warm radial sun glow
  float sun = exp(-length(p - vec2(0.35, -0.15)) * 1.35);
  col += vec3(0.95, 0.42, 0.16) * sun * 0.52;

  // Sculpted folded ribbons
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float wave = sin(p.x * (1.25 + fi * 0.22) + fi * 1.15 + t * 0.14) * (0.24 - fi * 0.025)
               + cos(p.x * 0.65 - fi * 0.7) * 0.14;
    float center = -0.35 + fi * 0.16 + wave;
    float d = p.y - center;
    float ribbon = smoothstep(-0.32, 0.02, d) * (1.0 - smoothstep(0.02, 0.42, d));
    float ridge = exp(-abs(d) * 9.5);

    vec3 cA = mix(vec3(0.98, 0.32, 0.18), vec3(1.0, 0.68, 0.16), fi / 4.0);
    vec3 cB = mix(vec3(0.84, 0.14, 0.42), vec3(0.99, 0.86, 0.44), fi / 4.0);
    vec3 rCol = mix(cA, cB, smoothstep(-1.1, 1.1, p.x + fi * 0.2));
    // Sculptural shadow on bottom fold, luminous highlight on crest
    float shade = smoothstep(-0.28, 0.16, d);
    rCol *= 0.62 + 0.55 * shade;
    rCol += vec3(1.0, 0.92, 0.76) * ridge * 0.38;

    float mask = smoothstep(-0.04, 0.06, -d) * 0.86;
    if (i == 0) col = mix(col, rCol, smoothstep(0.38, -0.02, d) * 0.92);
    else col = mix(col, rCol, ribbon * 0.82 + ridge * 0.25);
    col += vec3(0.18, 0.04, 0.08) * mask * 0.04;
  }

  // Soft golden flare
  float flare = exp(-length(p - vec2(-0.55, 0.38)) * 1.7);
  col += vec3(0.25, 0.68, 1.0) * flare * 0.28;
  return col;
}

vec3 sceneSonoma(vec2 uv, float t) {
  // California rolling hills at golden twilight: teal ridges, mist, amber sky
  vec2 p = uv;
  vec3 sky = mix(vec3(0.98, 0.66, 0.44), vec3(0.16, 0.34, 0.52), smoothstep(0.28, 0.95, p.y));
  sky = mix(sky, vec3(0.09, 0.19, 0.34), smoothstep(0.68, 1.0, p.y));
  float horizonGlow = exp(-abs(p.y - 0.46) * 5.2) * (0.65 + 0.35 * sin(p.x * 3.14159));
  sky += vec3(1.0, 0.74, 0.42) * horizonGlow * 0.45;

  // Soft sunlit clouds
  float cl = fbm(vec2(p.x * 3.2 + t * 0.03, p.y * 5.5));
  sky = mix(sky, vec3(1.0, 0.86, 0.74), smoothstep(0.45, 0.78, cl) * smoothstep(0.38, 0.82, p.y) * 0.35);

  vec3 col = sky;
  // 5 layered hills
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float freq = 2.2 + fi * 0.85;
    float h = 0.50 - fi * 0.095
            + sin(p.x * freq + fi * 1.7 + 0.4) * (0.065 - fi * 0.008)
            + sin(p.x * freq * 2.1 - fi * 2.3) * 0.022
            + (fbm(vec2(p.x * 6.0 + fi * 3.0, fi)) - 0.5) * 0.028;
    float hill = smoothstep(h + 0.005, h - 0.005, p.y);
    float mist = exp(-max(h - p.y, 0.0) * 14.0);

    vec3 nearCol = vec3(0.04, 0.22, 0.24);
    vec3 farCol  = vec3(0.24, 0.48, 0.52);
    vec3 hillCol = mix(farCol, nearCol, fi / 4.0);
    // Warm sunlit ridge edge
    hillCol += vec3(0.88, 0.58, 0.36) * mist * (0.36 - fi * 0.05);
    // Subtle vineyard contour stripes on foreground hills
    if (i >= 3) {
      float stripe = 0.5 + 0.5 * sin((p.x * 28.0 + sin(p.y * 14.0) * 1.4));
      hillCol *= 0.90 + 0.16 * stripe;
    }
    col = mix(col, hillCol, hill);
  }
  return col;
}

vec3 scenePrism(vec2 uv, float t) {
  // iPadOS 26 iridescent liquid silk sculpture in cyan, violet, magenta & sapphire
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uRes.x / max(uRes.y, 1.0);

  vec3 col = mix(vec3(0.04, 0.06, 0.16), vec3(0.08, 0.16, 0.34), uv.y);

  // Flowing domain-warped ribbons
  vec2 q = p;
  q.x += 0.25 * sin(p.y * 2.4 + t * 0.22);
  q.y += 0.22 * cos(p.x * 1.9 - t * 0.18);

  float band1 = sin(q.x * 2.6 + q.y * 2.1 + t * 0.25);
  float band2 = cos(q.x * 1.8 - q.y * 2.8 - t * 0.2);
  float band3 = sin(length(q - vec2(0.25, -0.1)) * 4.2 - t * 0.3);

  vec3 cCyan   = vec3(0.10, 0.86, 0.96);
  vec3 cViolet = vec3(0.56, 0.24, 0.98);
  vec3 cRose   = vec3(0.98, 0.26, 0.62);
  vec3 cMint   = vec3(0.18, 0.95, 0.72);
  vec3 cGold   = vec3(1.00, 0.82, 0.42);

  col = mix(col, cViolet, smoothstep(-0.3, 0.85, band1) * 0.72);
  col = mix(col, cCyan,   smoothstep(0.05, 0.92, band2) * 0.76);
  col = mix(col, cRose,   smoothstep(0.25, 0.96, band1 * band2 + 0.35) * 0.68);
  col += cMint * pow(max(0.0, band3), 3.0) * 0.42;

  // Crisp glossy specular arcs to give strong refraction contrast
  float arc1 = exp(-abs(q.y - 0.32 * sin(q.x * 1.6 + 0.5)) * 10.0);
  float arc2 = exp(-abs(q.y + 0.38 * cos(q.x * 1.3 - 0.4)) * 11.0);
  col += vec3(0.88, 0.96, 1.0) * arc1 * 0.55;
  col += cGold * arc2 * 0.36;

  // High-contrast floating refractive spheres in background
  float orb1 = smoothstep(0.34, 0.0, length(p - vec2(-0.72, 0.34)));
  float orb2 = smoothstep(0.42, 0.0, length(p - vec2(0.75, -0.26)));
  col += cCyan * orb1 * 0.45 + cRose * orb2 * 0.45;
  return col;
}

vec3 sceneAurora(vec2 uv, float t) {
  // Live animated northern lights curtains over starry alpine twilight
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uRes.x / max(uRes.y, 1.0);

  vec3 col = mix(vec3(0.02, 0.04, 0.10), vec3(0.06, 0.10, 0.22), smoothstep(1.0, 0.0, uv.y));

  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float x = p.x * (1.1 + fi * 0.25) + fi * 1.4;
    float curtain = sin(x * 1.9 + t * (0.42 + fi * 0.12)) * 0.34
                  + sin(x * 3.7 - t * 0.31 + fi) * 0.14;
    float dy = p.y - (curtain - 0.05 + fi * 0.14);
    float band = exp(-abs(dy) * (4.2 - fi * 0.3)) * smoothstep(-0.75, 0.55, dy + 0.45);
    float shimmer = 0.65 + 0.35 * sin(x * 9.0 + t * 1.1 + fi * 2.0);
    vec3 aCol = mix(vec3(0.08, 0.96, 0.66), vec3(0.45, 0.38, 1.0), fi / 3.0);
    if (i == 3) aCol = vec3(0.95, 0.28, 0.72);
    col += aCol * band * shimmer * 0.52;
  }

  // Luminous bokeh circles that drift slowly for dramatic live lens refraction
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    vec2 center = vec2(
      sin(t * 0.22 + fi * 1.9) * 1.05,
      cos(t * 0.19 + fi * 2.3) * 0.58
    );
    float r = 0.16 + 0.06 * sin(fi * 3.1);
    float b = smoothstep(r, r * 0.15, length(p - center));
    vec3 bCol = mix(vec3(0.22, 0.88, 0.98), vec3(0.98, 0.46, 0.74), fract(fi * 0.37));
    col += bCol * b * 0.26;
  }
  return col;
}

vec3 sceneEditorial(vec2 uv) {
  // Clean warm alabaster or slate architectural backdrop (pairs with Swiss typography overlay)
  vec3 lightBg = mix(vec3(0.96, 0.95, 0.93), vec3(0.90, 0.92, 0.95), uv.y);
  vec3 darkBg  = mix(vec3(0.07, 0.08, 0.11), vec3(0.11, 0.13, 0.18), uv.y);
  vec3 col = mix(lightBg, darkBg, uDark);

  // Subtle architectural color accents along edges so dispersion always pops
  vec2 p = uv * 2.0 - 1.0;
  col += vec3(0.16, 0.52, 0.96) * exp(-length(p - vec2(-0.78, 0.65)) * 1.9) * (uDark > 0.5 ? 0.32 : 0.16);
  col += vec3(0.96, 0.36, 0.26) * exp(-length(p - vec2(0.82, -0.58)) * 1.9) * (uDark > 0.5 ? 0.30 : 0.15);
  col += vec3(0.16, 0.82, 0.64) * exp(-length(p - vec2(0.12, 0.75)) * 2.2) * (uDark > 0.5 ? 0.24 : 0.12);
  return col;
}

vec3 evalScene(int sc, vec2 uv, float t) {
  if (sc == 0) return sceneVentura(uv, t);
  if (sc == 1) return sceneSonoma(uv, t);
  if (sc == 2) return scenePrism(uv, t);
  if (sc == 3) return sceneAurora(uv, t);
  return sceneEditorial(uv);
}

void main() {
  vec3 col;
  if (uHasCustom > 0.5) {
    // Aspect-cover fit for custom user image
    float stageAspect = uRes.x / max(uRes.y, 1.0);
    float imgAspect = uCustomSize.x / max(uCustomSize.y, 1.0);
    vec2 uv = vUv;
    if (stageAspect > imgAspect) {
      float scale = imgAspect / stageAspect;
      uv.y = (uv.y - 0.5) * scale + 0.5;
    } else {
      float scale = stageAspect / imgAspect;
      uv.x = (uv.x - 0.5) * scale + 0.5;
    }
    col = texture(uCustomTex, clamp(uv, 0.0, 1.0)).rgb;
  } else if (uSweep.w > 0.001) {
    // Real-time optical chromatic Sweep wave transitioning between scenes
    float aspect = uRes.x / max(uRes.y, 1.0);
    vec2 delta = vUv - uSweep.xy;
    vec2 p = vec2(delta.x * aspect, delta.y);
    float dist = length(p);
    vec2 dir = p / max(dist, 1e-4);
    float edge = dist - uSweep.z;
    float band = exp(-pow(edge / 0.145, 2.0)) * uSweep.w;
    float crest = exp(-pow(edge / 0.036, 2.0)) * uSweep.w;
    vec2 push = vec2(dir.x / aspect, dir.y) * band * 0.042;
    vec2 disp = vec2(dir.x / aspect, dir.y) * band * 0.015;
    float reveal = smoothstep(0.055, -0.055, edge);

    vec2 uvR = clamp(vUv - push + disp, 0.0, 1.0);
    vec2 uvG = clamp(vUv - push, 0.0, 1.0);
    vec2 uvB = clamp(vUv - push - disp, 0.0, 1.0);

    vec3 nextCol = vec3(
      evalScene(uScene, uvR, uTime).r,
      evalScene(uScene, uvG, uTime).g,
      evalScene(uScene, uvB, uTime).b
    );
    vec3 prevCol = vec3(
      evalScene(uPrevScene, uvR, uTime).r,
      evalScene(uPrevScene, uvG, uTime).g,
      evalScene(uPrevScene, uvB, uTime).b
    );
    col = mix(prevCol, nextCol, reveal);
    col += uSweepColor * pow(band, 1.2) * 0.72;
    col += mix(uSweepColor, vec3(1.0), 0.65) * crest * 0.42;
  } else {
    col = evalScene(uScene, vUv, uTime);
  }

  // Composite crisp 2D canvas overlay (editorial typography, calibration grid, audio bars)
  if (uHasOverlay > 0.5) {
    vec4 ov = texture(uOverlayTex, vUv);
    col = col * (1.0 - ov.a) + ov.rgb;
  }

  // Gentle vignette on dark scenes for depth
  vec2 vig = vUv * 2.0 - 1.0;
  col *= 1.0 - dot(vig, vig) * (uScene == 4 ? 0.04 : 0.08);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

  /* ---------- Fullscreen Texture Blit Shader ---------- */
  const BLIT_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
void main() {
  fragColor = texture(uTex, vUv);
}`;

  /* ---------- Optical Liquid Glass Quad Vertex Shader ---------- */
  const GLASS_VERT = `#version 300 es
uniform vec2 uStageSize;   // CSS pixels
uniform vec4 uRect;        // (left, top, width, height) in stage CSS px
uniform float uPad;        // shadow margin in CSS px

out vec2 vLocal;           // px from glass center (y-down)
out vec2 vStagePx;         // px from stage top-left (y-down)

void main() {
  // 2-triangle quad (6 vertices)
  vec2 corners[6] = vec2[6](
    vec2(0.0, 0.0), vec2(1.0, 0.0), vec2(0.0, 1.0),
    vec2(1.0, 0.0), vec2(1.0, 1.0), vec2(0.0, 1.0)
  );
  vec2 c = corners[gl_VertexID];
  vec2 boxSize = uRect.zw + vec2(uPad * 2.0);
  vec2 pos = uRect.xy - vec2(uPad) + c * boxSize;

  vStagePx = pos;
  vLocal = pos - (uRect.xy + uRect.zw * 0.5);

  vec2 ndc = vec2(
    (pos.x / max(uStageSize.x, 1.0)) * 2.0 - 1.0,
    1.0 - (pos.y / max(uStageSize.y, 1.0)) * 2.0
  );
  gl_Position = vec4(ndc, 0.0, 1.0);
}`;

  /* ---------- Optical Liquid Glass Fragment Shader ---------- */
  const GLASS_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uUnder;
uniform vec2 uStageSize;
uniform vec2 uGlassSize;
uniform float uRadius;
uniform float uCurve;       // 2.0 = circle, 4.0 = Apple squircle, up to 8.0
uniform float uDepth;       // bezel width in px
uniform float uBend;        // refraction pull magnitude in px (can be negative!)
uniform float uSplit;       // chromatic dispersion factor (0..2.5)
uniform float uZoom;        // center magnification (0.7..2.2)
uniform float uSoft;        // frost mip level (0..5.5)
uniform float uFinest;      // base mip offset for DPI
uniform float uSaturation;  // vibrancy saturation (1.0..2.2)
uniform float uGain;        // brightness lift (0.9..1.35)
uniform vec4 uTint;         // rgba tint veil
uniform vec3 uLight;        // (lineWidthPx, intensity, innerGlowPx)
uniform vec2 uLightDir;     // normalized key light vector (top-down space)
uniform float uIridescence; // subtle prism edge sheen (0..1)
uniform vec3 uPointerGlow;  // (localX, localY, strength) interactive press/hover bloom
uniform vec3 uShadow;       // (offsetY, blurPx, alpha)
uniform vec4 uFlags;        // (enableFrost, enableRefract, enableDispersion, enableRim)
uniform float uOpacity;     // overall opacity for transitions

in vec2 vLocal;
in vec2 vStagePx;
out vec4 fragColor;

// 9-tap Gaussian mipmap filter for silky, artifact-free frosted glass
vec3 sampleMedia(vec2 stagePx, float level) {
  vec2 uv = vec2(stagePx.x / uStageSize.x, 1.0 - stagePx.y / uStageSize.y);
  uv = clamp(uv, vec2(0.001), vec2(0.999));
  if (level < 0.45) return textureLod(uUnder, uv, level).rgb;
  float finer = max(level - 1.0, 0.0);
  vec2 texel = exp2(finer) / vec2(textureSize(uUnder, 0));
  vec3 sum = textureLod(uUnder, uv, finer).rgb * 4.0;
  sum += (
    textureLod(uUnder, clamp(uv + vec2(texel.x, 0.0), 0.001, 0.999), finer).rgb +
    textureLod(uUnder, clamp(uv - vec2(texel.x, 0.0), 0.001, 0.999), finer).rgb +
    textureLod(uUnder, clamp(uv + vec2(0.0, texel.y), 0.001, 0.999), finer).rgb +
    textureLod(uUnder, clamp(uv - vec2(0.0, texel.y), 0.001, 0.999), finer).rgb
  ) * 2.0;
  sum += (
    textureLod(uUnder, clamp(uv + texel, 0.001, 0.999), finer).rgb +
    textureLod(uUnder, clamp(uv - texel, 0.001, 0.999), finer).rgb +
    textureLod(uUnder, clamp(uv + vec2(texel.x, -texel.y), 0.001, 0.999), finer).rgb +
    textureLod(uUnder, clamp(uv + vec2(-texel.x, texel.y), 0.001, 0.999), finer).rgb
  );
  return sum / 16.0;
}

// Superellipse unit normal at point on x^e + y^e = 1
vec2 superFacing(vec2 at, float e) {
  float m = max(at.x, at.y);
  vec2 u = max(at / max(m, 1e-6), vec2(1e-6));
  return normalize(pow(u, vec2(e - 1.0)));
}

// Radial projection onto x^e + y^e = 1
vec2 superOnto(vec2 at, float e) {
  float m = max(at.x, at.y);
  vec2 u = max(at / max(m, 1e-6), vec2(1e-6));
  float d = pow(pow(u.x, e) + pow(u.y, e), 1.0 / e);
  return u / max(d, 1e-6);
}

// Signed distance to superellipse-cornered rounded box
float sdSuperBox(vec2 p, vec2 halfSize, float r, float e) {
  float rad = min(r, min(halfSize.x, halfSize.y));
  vec2 corner = abs(p) - halfSize + rad;
  if (abs(e - 2.0) < 0.02 || rad <= 0.5 || corner.x <= 0.0 || corner.y <= 0.0) {
    return length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - rad;
  }
  vec2 at = corner / rad;
  vec2 near = superOnto(at, e);
  for (int i = 0; i < 6; i++) {
    vec2 n = superFacing(near, e);
    vec2 tang = vec2(-n.y, n.x);
    near = superOnto(max(near + tang * dot(at - near, tang), vec2(1e-6)), e);
  }
  vec2 nf = superFacing(near, e);
  return sign(dot(at - near, nf)) * distance(at, near) * rad;
}

// Smooth outward normal of rounded box for rim refraction and specular
vec2 boxNormal(vec2 p, vec2 halfSize, float r, float e) {
  float turn = min(max(r, 4.0), min(halfSize.x, halfSize.y));
  vec2 q = abs(p) - halfSize + turn;
  if (q.x > 0.0 && q.y > 0.0) {
    vec2 n = abs(e - 2.0) < 0.02 ? normalize(q) : superFacing(q, e);
    return sign(p) * n;
  }
  return q.x > q.y ? vec2(sign(p.x), 0.0) : vec2(0.0, sign(p.y));
}

void main() {
  vec2 halfSize = uGlassSize * 0.5;
  float rad = min(uRadius, min(halfSize.x, halfSize.y));
  float edge = sdSuperBox(vLocal, halfSize, rad, uCurve);

  // Analytical soft drop shadow outside glass boundary
  float shadowAlpha = 0.0;
  if (uShadow.z > 0.001) {
    vec2 sp = vLocal - vec2(0.0, uShadow.x);
    float sedge = sdSuperBox(sp, halfSize * 0.992, rad, uCurve);
    float blur = max(uShadow.y, 1.0);
    shadowAlpha = (1.0 - smoothstep(-blur * 0.25, blur * 1.35, sedge)) * uShadow.z;
  }

  float mask = clamp(0.5 - edge, 0.0, 1.0);
  if (mask <= 0.001 && shadowAlpha <= 0.001) discard;

  vec4 outCol = vec4(0.0, 0.0, 0.0, shadowAlpha);

  if (mask > 0.001) {
    vec2 outDir = boxNormal(vLocal, halfSize, rad, uCurve);
    float dNorm = clamp(-edge / max(uDepth, 0.5), 0.0, 1.0);

    // Quarter-circle dome bezel slope: steep refraction at rim, flat/smooth inside
    float pull = (uFlags.y > 0.5)
      ? uBend * (1.0 - sqrt(max(0.0, (2.0 - dNorm) * dNorm)))
      : 0.0;

    float zoomFactor = (uFlags.y > 0.5) ? uZoom : 1.0;
    vec2 centerStage = vStagePx - vLocal;
    vec2 baseSample = centerStage + vLocal / max(zoomFactor, 0.25) - outDir * pull;

    float softLvl = (uFlags.x > 0.5) ? uSoft : 0.0;
    float level = max(0.0, uFinest + softLvl);

    vec2 spread = (uFlags.z > 0.5 && uFlags.y > 0.5)
      ? outDir * pull * uSplit
      : vec2(0.0);

    vec3 glassRgb;
    if (dot(spread, spread) < 0.05) {
      glassRgb = sampleMedia(baseSample, level);
    } else {
      // 7-tap spectral chromatic dispersion with anti-banding adaptive mip level
      float wide = max(level, uFinest + log2(max(length(spread) / 2.6, 1.0)));
      vec3 a = sampleMedia(baseSample + spread, wide);
      vec3 b = sampleMedia(baseSample + spread * 0.6667, wide);
      vec3 c = sampleMedia(baseSample + spread * 0.3333, wide);
      vec3 d = sampleMedia(baseSample, wide);
      vec3 e = sampleMedia(baseSample - spread * 0.3333, wide);
      vec3 f = sampleMedia(baseSample - spread * 0.6667, wide);
      vec3 g = sampleMedia(baseSample - spread, wide);
      glassRgb = vec3(
        (a.r + b.r * 0.6667 + c.r * 0.3333) * 0.5,
        (b.g * 0.3333 + c.g * 0.6667 + d.g + e.g * 0.6667 + f.g * 0.3333) / 3.0,
        (e.b * 0.3333 + f.b * 0.6667 + g.b) * 0.5
      );
    }

    // Optical vibrancy: gain + luminance-preserving saturation + translucent tint veil
    glassRgb = clamp(glassRgb * uGain, 0.0, 1.0);
    float luma = dot(glassRgb, vec3(0.2126, 0.7152, 0.0722));
    glassRgb = clamp(mix(vec3(luma), glassRgb, uSaturation), 0.0, 1.0);
    glassRgb = mix(glassRgb, uTint.rgb, uTint.a);

    // Subtle internal Fresnel curvature shading (gives 3D dome volume)
    if (uFlags.y > 0.5) {
      float domeShade = (1.0 - dNorm);
      float topCatch = dot(outDir, uLightDir);
      glassRgb += vec3(0.06) * domeShade * max(topCatch, 0.0);
      glassRgb *= 1.0 - 0.055 * domeShade * max(-topCatch, 0.0);
    }

    // Interactive pointer/press internal specular bloom
    if (uPointerGlow.z > 0.001) {
      float pDist = length(vLocal - uPointerGlow.xy);
      float pRadius = max(min(uGlassSize.x, uGlassSize.y) * 0.85, 42.0);
      float bloom = exp(-pow(pDist / pRadius, 2.0) * 2.2) * uPointerGlow.z;
      glassRgb = mix(glassRgb, vec3(1.0), bloom * 0.34);
    }

    // Dual-axis specular rim highlight + subtle chromatic rim sheen
    if (uFlags.w > 0.5 && uLight.y > 0.001) {
      float line = clamp(1.0 + edge / max(uLight.x, 0.5), 0.0, 1.0);
      float glow = clamp(1.0 + edge / max(uLight.z, 1.0), 0.0, 1.0);
      float key = clamp(dot(outDir, uLightDir), 0.0, 1.0);
      float fill = clamp(dot(outDir, -uLightDir), 0.0, 1.0);
      float rimShape = max(line * line, 0.42 * glow * glow);
      float lit = uLight.y * (0.26 + 0.74 * max(pow(key, 1.25), 0.58 * pow(fill, 1.35))) * rimShape;

      vec3 rimCol = vec3(1.0);
      if (uIridescence > 0.01) {
        float ang = atan(outDir.y, outDir.x);
        vec3 prism = 0.55 + 0.45 * cos(ang * 2.0 + vec3(0.0, 2.094, 4.188));
        rimCol = mix(vec3(1.0), mix(vec3(1.0), prism, 0.58), uIridescence * (line * 0.8 + glow * 0.25));
      }
      glassRgb = mix(glassRgb, rimCol, clamp(lit, 0.0, 0.92));

      // Ultra-thin dark exterior contrast bevel (1px micro-definition on bright backdrops)
      float outerBevel = smoothstep(-2.0, -0.4, edge) * (1.0 - smoothstep(-0.4, 0.4, edge));
      glassRgb *= 1.0 - outerBevel * 0.07;
    }

    // Composite glass body over analytical soft shadow (premultiplied-clean blend)
    vec4 glassPremul = vec4(glassRgb * mask, mask);
    vec4 shadowPremul = vec4(0.0, 0.0, 0.0, shadowAlpha * (1.0 - mask));
    outCol = glassPremul + shadowPremul;
  }

  fragColor = outCol * uOpacity;
}`;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error('LiquidGlass shader error:', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function createProgram(gl, vertSrc, fragSrc) {
    const v = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
    const f = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
    if (!v || !f) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, v);
    gl.attachShader(prog, f);
    gl.linkProgram(prog);
    gl.deleteShader(v);
    gl.deleteShader(f);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('LiquidGlass program link error:', gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  function createMipTexture(gl, w, h) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, Math.max(1, w), Math.max(1, h), 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  const SCENE_MAP = {
    ventura: 0,
    sonoma: 1,
    prism: 2,
    aurora: 3,
    editorial: 4,
    typography: 4,
  };

  /**
   * Default optical preset definitions
   */
  const PRESETS = {
    clear: {
      depth: 22, bend: 20, split: 0.48, zoom: 1.04, soft: 0.45,
      saturation: 1.55, gain: 1.07, tint: [1, 1, 1, 0.08],
      light: [1.5, 0.62, 13], iridescence: 0.25, curve: 3.6,
      shadow: [12, 22, 0.24],
    },
    frosted: {
      depth: 20, bend: 14, split: 0.22, zoom: 1.02, soft: 2.85,
      saturation: 1.48, gain: 1.08, tint: [1, 1, 1, 0.16],
      light: [1.4, 0.54, 11], iridescence: 0.12, curve: 3.6,
      shadow: [10, 20, 0.20],
    },
    crystal: {
      depth: 36, bend: 36, split: 0.92, zoom: 1.24, soft: 0.0,
      saturation: 1.38, gain: 1.06, tint: [0.95, 0.98, 1.0, 0.04],
      light: [1.8, 0.80, 18], iridescence: 0.55, curve: 2.0,
      shadow: [16, 26, 0.30],
    },
    tinted: {
      depth: 24, bend: 19, split: 0.38, zoom: 1.04, soft: 1.65,
      saturation: 1.65, gain: 1.04, tint: [0.16, 0.48, 0.98, 0.26],
      light: [1.5, 0.64, 14], iridescence: 0.30, curve: 3.6,
      shadow: [12, 22, 0.24],
    },
    darkGlass: {
      depth: 22, bend: 18, split: 0.34, zoom: 1.03, soft: 2.1,
      saturation: 1.42, gain: 0.92, tint: [0.06, 0.08, 0.13, 0.34],
      light: [1.4, 0.52, 12], iridescence: 0.22, curve: 3.8,
      shadow: [14, 24, 0.34],
    },
    droplet: {
      depth: 18, bend: 24, split: 0.72, zoom: 1.18, soft: 0.0,
      saturation: 1.35, gain: 1.12, tint: [1, 1, 1, 0.05],
      light: [1.6, 0.82, 11], iridescence: 0.45, curve: 2.0,
      shadow: [6, 14, 0.24],
    },
  };

  /**
   * LiquidGlassStage: manages one WebGL2 canvas + its backdrop + registered DOM glass surfaces
   */
  class LiquidGlassStage {
    constructor(stageEl, options = {}) {
      this.stageEl = stageEl;
      this.options = options;
      this.scene = options.scene || stageEl.dataset.scene || 'ventura';
      this.prevScene = this.scene;
      this.sweep = { active: false, start: 0, duration: 920, origin: [0.5, 0.5], color: [0.22, 0.62, 1.0] };
      this._regSeq = 0;
      this.dark = options.dark !== undefined ? options.dark : true;
      this.animated = options.animated || false;
      this.overlayPainter = options.overlayPainter || null;
      this.surfaces = new Map(); // domEl -> config
      this.visible = true;
      this.dirtyBackdrop = true;
      this.customImage = null;
      this.customSize = [1, 1];
      this.lightDir = [-0.7071, -0.7071];
      this.targetLightDir = [-0.7071, -0.7071];
      this.pointerLocal = null;
      this.startTime = performance.now();
      this.frameCount = 0;
      this.fps = 60;
      this.lastFpsCheck = performance.now();
      this.onFps = options.onFps || null;
      this.destroyed = false;

      // Create WebGL2 canvas inside stage
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'lg-webgl-canvas';
      this.canvas.setAttribute('aria-hidden', 'true');
      stageEl.insertBefore(this.canvas, stageEl.firstChild);

      const gl = this.canvas.getContext('webgl2', {
        antialias: false,
        alpha: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        powerPreference: 'high-performance',
      });

      if (!gl) {
        this.supported = false;
        stageEl.classList.add('lg-fallback');
        return;
      }

      this.supported = true;
      this.gl = gl;
      stageEl.classList.add('lg-webgl-active');

      this._initGL();
      this._initObservers();
      this._initPointerTracking();
      this.resize();
      this._loop();
    }

    _initGL() {
      const gl = this.gl;
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);

      this.bgProg = createProgram(gl, FULLSCREEN_VERT, BACKDROP_FRAG);
      this.blitProg = createProgram(gl, FULLSCREEN_VERT, BLIT_FRAG);
      this.glassProg = createProgram(gl, GLASS_VERT, GLASS_FRAG);

      this.bgLoc = {
        uScene: gl.getUniformLocation(this.bgProg, 'uScene'),
        uPrevScene: gl.getUniformLocation(this.bgProg, 'uPrevScene'),
        uTime: gl.getUniformLocation(this.bgProg, 'uTime'),
        uRes: gl.getUniformLocation(this.bgProg, 'uRes'),
        uDark: gl.getUniformLocation(this.bgProg, 'uDark'),
        uOverlayTex: gl.getUniformLocation(this.bgProg, 'uOverlayTex'),
        uHasOverlay: gl.getUniformLocation(this.bgProg, 'uHasOverlay'),
        uCustomTex: gl.getUniformLocation(this.bgProg, 'uCustomTex'),
        uHasCustom: gl.getUniformLocation(this.bgProg, 'uHasCustom'),
        uCustomSize: gl.getUniformLocation(this.bgProg, 'uCustomSize'),
        uSweep: gl.getUniformLocation(this.bgProg, 'uSweep'),
        uSweepColor: gl.getUniformLocation(this.bgProg, 'uSweepColor'),
      };

      this.blitLoc = {
        uTex: gl.getUniformLocation(this.blitProg, 'uTex'),
      };

      this.gLoc = {
        uUnder: gl.getUniformLocation(this.glassProg, 'uUnder'),
        uStageSize: gl.getUniformLocation(this.glassProg, 'uStageSize'),
        uRect: gl.getUniformLocation(this.glassProg, 'uRect'),
        uPad: gl.getUniformLocation(this.glassProg, 'uPad'),
        uGlassSize: gl.getUniformLocation(this.glassProg, 'uGlassSize'),
        uRadius: gl.getUniformLocation(this.glassProg, 'uRadius'),
        uCurve: gl.getUniformLocation(this.glassProg, 'uCurve'),
        uDepth: gl.getUniformLocation(this.glassProg, 'uDepth'),
        uBend: gl.getUniformLocation(this.glassProg, 'uBend'),
        uSplit: gl.getUniformLocation(this.glassProg, 'uSplit'),
        uZoom: gl.getUniformLocation(this.glassProg, 'uZoom'),
        uSoft: gl.getUniformLocation(this.glassProg, 'uSoft'),
        uFinest: gl.getUniformLocation(this.glassProg, 'uFinest'),
        uSaturation: gl.getUniformLocation(this.glassProg, 'uSaturation'),
        uGain: gl.getUniformLocation(this.glassProg, 'uGain'),
        uTint: gl.getUniformLocation(this.glassProg, 'uTint'),
        uLight: gl.getUniformLocation(this.glassProg, 'uLight'),
        uLightDir: gl.getUniformLocation(this.glassProg, 'uLightDir'),
        uIridescence: gl.getUniformLocation(this.glassProg, 'uIridescence'),
        uPointerGlow: gl.getUniformLocation(this.glassProg, 'uPointerGlow'),
        uShadow: gl.getUniformLocation(this.glassProg, 'uShadow'),
        uFlags: gl.getUniformLocation(this.glassProg, 'uFlags'),
        uOpacity: gl.getUniformLocation(this.glassProg, 'uOpacity'),
      };

      this.backdropFBO = gl.createFramebuffer();
      this.stageFBO = gl.createFramebuffer();
      this.backdropTex = null;
      this.stageTex = null;

      // 2D Overlay texture
      this.overlayCanvas = document.createElement('canvas');
      this.overlayCtx = this.overlayCanvas.getContext('2d');
      this.overlayTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.overlayTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      // Custom image texture
      this.customTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.customTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      this.canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.supported = false;
        this.stageEl.classList.add('lg-fallback');
        this.stageEl.classList.remove('lg-webgl-active');
      });
    }

    _initObservers() {
      this._ro = new ResizeObserver(() => this.resize());
      this._ro.observe(this.stageEl);

      this._io = new IntersectionObserver(
        (entries) => {
          this.visible = entries[0] ? entries[0].isIntersecting : true;
        },
        { rootMargin: '120px 0px' }
      );
      this._io.observe(this.stageEl);
    }

    _initPointerTracking() {
      this.stageEl.addEventListener('pointermove', (e) => {
        const r = this.stageEl.getBoundingClientRect();
        const nx = ((e.clientX - r.left) / Math.max(r.width, 1)) * 2 - 1;
        const ny = ((e.clientY - r.top) / Math.max(r.height, 1)) * 2 - 1;
        this.pointerLocal = { x: e.clientX - r.left, y: e.clientY - r.top };
        // Gently tilt key light direction based on pointer position
        const lx = -0.55 + nx * 0.45;
        const ly = -0.65 + ny * 0.35;
        const len = Math.hypot(lx, ly) || 1;
        this.targetLightDir = [lx / len, ly / len];
      });
      this.stageEl.addEventListener('pointerleave', () => {
        this.pointerLocal = null;
        this.targetLightDir = [-0.7071, -0.7071];
      });
    }

    resize() {
      if (!this.supported) return;
      const rect = this.stageEl.getBoundingClientRect();
      const cssW = Math.max(1, Math.round(rect.width));
      const cssH = Math.max(1, Math.round(rect.height));
      const baseDpr = Math.min(window.devicePixelRatio || 1, 2);
      // Cap backing store so tall single-column mobile stages stay fast & memory-safe
      const maxDim = 2400;
      const dpr = Math.min(baseDpr, maxDim / Math.max(cssW, cssH, 1));
      const pxW = Math.max(1, Math.round(cssW * dpr));
      const pxH = Math.max(1, Math.round(cssH * dpr));

      if (this.pxW === pxW && this.pxH === pxH && this.cssW === cssW && this.cssH === cssH) return;

      this.cssW = cssW;
      this.cssH = cssH;
      this.dpr = dpr;
      this.pxW = pxW;
      this.pxH = pxH;
      this.canvas.width = pxW;
      this.canvas.height = pxH;

      const gl = this.gl;
      if (this.backdropTex) gl.deleteTexture(this.backdropTex);
      if (this.stageTex) gl.deleteTexture(this.stageTex);

      this.backdropTex = createMipTexture(gl, pxW, pxH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.backdropFBO);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.backdropTex, 0);

      this.stageTex = createMipTexture(gl, pxW, pxH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.stageFBO);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.stageTex, 0);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      this.overlayCanvas.width = pxW;
      this.overlayCanvas.height = pxH;
      this.dirtyBackdrop = true;
    }

    setScene(sceneName) {
      this.prevScene = this.scene;
      this.scene = sceneName;
      if (sceneName !== 'custom') this.customImage = null;
      this.stageEl.dataset.scene = sceneName;
      this.dirtyBackdrop = true;
    }

    triggerSweep(opts = {}) {
      const originX = opts.x !== undefined ? opts.x / Math.max(this.cssW || 1, 1) : 0.5;
      const originY = opts.y !== undefined ? 1 - opts.y / Math.max(this.cssH || 1, 1) : 0.5;
      this.prevScene = this.scene;
      if (opts.nextScene) {
        this.scene = opts.nextScene;
        if (opts.nextScene !== 'custom') this.customImage = null;
        this.stageEl.dataset.scene = opts.nextScene;
      }
      this.sweep = {
        active: true,
        start: performance.now(),
        duration: opts.duration || 950,
        origin: [Math.min(1, Math.max(0, originX)), Math.min(1, Math.max(0, originY))],
        color: opts.color || [0.22, 0.62, 1.0],
      };
      this.dirtyBackdrop = true;
    }

    setDark(isDark) {
      this.dark = !!isDark;
      this.dirtyBackdrop = true;
    }

    setCustomImage(img) {
      if (!this.supported) return;
      const gl = this.gl;
      this.customImage = img;
      this.customSize = [img.naturalWidth || img.width || 1, img.naturalHeight || img.height || 1];
      gl.bindTexture(gl.TEXTURE_2D, this.customTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      this.scene = 'custom';
      this.stageEl.dataset.scene = 'custom';
      this.dirtyBackdrop = true;
    }

    invalidateBackdrop() {
      this.dirtyBackdrop = true;
    }

    register(el, config = {}) {
      const preset = PRESETS[config.preset || 'clear'] || PRESETS.clear;
      const entry = {
        el,
        layer: config.layer || 0,
        order: config.order || 0,
        _seq: ++this._regSeq,
        preset: config.preset || 'clear',
        depth: config.depth ?? preset.depth,
        bend: config.bend ?? preset.bend,
        split: config.split ?? preset.split,
        zoom: config.zoom ?? preset.zoom,
        soft: config.soft ?? preset.soft,
        saturation: config.saturation ?? preset.saturation,
        gain: config.gain ?? preset.gain,
        tint: config.tint ? [...config.tint] : [...preset.tint],
        light: config.light ? [...config.light] : [...preset.light],
        iridescence: config.iridescence ?? preset.iridescence,
        curve: config.curve ?? preset.curve,
        radius: config.radius ?? null, // null = read from computed border-radius
        shadow: config.shadow ? [...config.shadow] : [...preset.shadow],
        flags: config.flags ? [...config.flags] : [1, 1, 1, 1],
        opacity: config.opacity ?? 1,
        interactiveGlow: config.interactiveGlow !== false,
        pressBoost: 0,
        hoverGlow: 0,
        glowLocal: [0, 0],
        hidden: false,
      };
      this.surfaces.set(el, entry);
      return entry;
    }

    unregister(el) {
      this.surfaces.delete(el);
    }

    getSurface(el) {
      return this.surfaces.get(el);
    }

    applyPreset(el, presetName) {
      const entry = this.surfaces.get(el);
      const p = PRESETS[presetName];
      if (!entry || !p) return;
      entry.preset = presetName;
      entry.depth = p.depth;
      entry.bend = p.bend;
      entry.split = p.split;
      entry.zoom = p.zoom;
      entry.soft = p.soft;
      entry.saturation = p.saturation;
      entry.gain = p.gain;
      entry.tint = [...p.tint];
      entry.light = [...p.light];
      entry.iridescence = p.iridescence;
      entry.curve = p.curve;
      entry.shadow = [...p.shadow];
    }

    _updateBackdrop(timeSec) {
      const gl = this.gl;

      // Paint 2D overlay canvas if provided (editorial typography, calibration grid, visualizer)
      let hasOverlay = false;
      if (this.overlayPainter) {
        const ctx = this.overlayCtx;
        ctx.save();
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.clearRect(0, 0, this.cssW, this.cssH);
        const painted = this.overlayPainter(ctx, this.cssW, this.cssH, timeSec, this.scene, this.dark);
        ctx.restore();
        if (painted !== false) {
          hasOverlay = true;
          gl.bindTexture(gl.TEXTURE_2D, this.overlayTex);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.overlayCanvas);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        }
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.backdropFBO);
      gl.viewport(0, 0, this.pxW, this.pxH);
      gl.disable(gl.BLEND);
      gl.useProgram(this.bgProg);
      gl.bindVertexArray(this.vao);

      const sceneIdx = SCENE_MAP[this.scene] ?? 0;
      const prevIdx = SCENE_MAP[this.prevScene] ?? sceneIdx;
      gl.uniform1i(this.bgLoc.uScene, sceneIdx);
      gl.uniform1i(this.bgLoc.uPrevScene, prevIdx);
      gl.uniform1f(this.bgLoc.uTime, timeSec);
      gl.uniform2f(this.bgLoc.uRes, this.pxW, this.pxH);
      gl.uniform1f(this.bgLoc.uDark, this.dark ? 1.0 : 0.0);

      let sweepRadius = 0;
      let sweepStrength = 0;
      if (this.sweep && this.sweep.active) {
        const p = Math.min(1, Math.max(0, (performance.now() - this.sweep.start) / this.sweep.duration));
        const eased = 1 - Math.pow(1 - p, 2.4);
        const aspect = this.pxW / Math.max(this.pxH, 1);
        const maxR = Math.hypot(aspect, 1.0) + 0.35;
        sweepRadius = eased * maxR;
        sweepStrength = Math.sin(p * Math.PI) * (1 - p * 0.28);
        if (p >= 1) {
          this.sweep.active = false;
          this.prevScene = this.scene;
          sweepStrength = 0;
        }
      }
      gl.uniform4f(
        this.bgLoc.uSweep,
        this.sweep.origin[0],
        this.sweep.origin[1],
        sweepRadius,
        sweepStrength
      );
      gl.uniform3f(
        this.bgLoc.uSweepColor,
        this.sweep.color[0],
        this.sweep.color[1],
        this.sweep.color[2]
      );

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.overlayTex);
      gl.uniform1i(this.bgLoc.uOverlayTex, 0);
      gl.uniform1f(this.bgLoc.uHasOverlay, hasOverlay ? 1.0 : 0.0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.customTex);
      gl.uniform1i(this.bgLoc.uCustomTex, 1);
      gl.uniform1f(this.bgLoc.uHasCustom, this.customImage ? 1.0 : 0.0);
      gl.uniform2f(this.bgLoc.uCustomSize, this.customSize[0], this.customSize[1]);

      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindTexture(gl.TEXTURE_2D, this.backdropTex);
      gl.generateMipmap(gl.TEXTURE_2D);
      this.dirtyBackdrop = false;
    }

    _drawSurface(entry, stageRect, sourceTex) {
      const el = entry.el;
      if (entry.hidden || entry.opacity <= 0.005) return;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;

      const left = r.left - stageRect.left;
      const top = r.top - stageRect.top;
      const w = r.width;
      const h = r.height;

      // Skip if completely outside stage
      if (left + w < -40 || top + h < -40 || left > this.cssW + 40 || top > this.cssH + 40) return;

      let radius = entry.radius;
      if (radius === null) {
        const cs = getComputedStyle(el);
        const br = parseFloat(cs.borderTopLeftRadius) || 0;
        radius = cs.borderTopLeftRadius.includes('%') ? Math.min(w, h) * (br / 100) : br;
      }

      // Compute interactive pointer glow if pointer is near/inside element
      let targetHover = 0;
      if (entry.interactiveGlow && this.pointerLocal) {
        const lx = this.pointerLocal.x - (left + w * 0.5);
        const ly = this.pointerLocal.y - (top + h * 0.5);
        if (Math.abs(lx) <= w * 0.55 && Math.abs(ly) <= h * 0.55) {
          targetHover = 1;
          entry.glowLocal[0] += (lx - entry.glowLocal[0]) * 0.25;
          entry.glowLocal[1] += (ly - entry.glowLocal[1]) * 0.25;
        }
      }
      entry.hoverGlow += (targetHover - entry.hoverGlow) * 0.14;
      const glowStrength = Math.min(1.5, entry.hoverGlow * 0.55 + entry.pressBoost * 1.15);

      const gl = this.gl;
      const pad = Math.max(24, entry.shadow[1] * 1.6 + Math.abs(entry.shadow[0]) + 4);
      const finest = Math.log2(this.dpr);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sourceTex);
      gl.uniform1i(this.gLoc.uUnder, 0);
      gl.uniform2f(this.gLoc.uStageSize, this.cssW, this.cssH);
      gl.uniform4f(this.gLoc.uRect, left, top, w, h);
      gl.uniform1f(this.gLoc.uPad, pad);
      gl.uniform2f(this.gLoc.uGlassSize, w, h);
      gl.uniform1f(this.gLoc.uRadius, radius);
      gl.uniform1f(this.gLoc.uCurve, entry.curve);
      gl.uniform1f(this.gLoc.uDepth, entry.depth);
      gl.uniform1f(this.gLoc.uBend, entry.bend);
      gl.uniform1f(this.gLoc.uSplit, entry.split);
      gl.uniform1f(this.gLoc.uZoom, entry.zoom);
      gl.uniform1f(this.gLoc.uSoft, entry.soft);
      gl.uniform1f(this.gLoc.uFinest, finest);
      gl.uniform1f(this.gLoc.uSaturation, entry.saturation);
      gl.uniform1f(this.gLoc.uGain, entry.gain);
      gl.uniform4f(this.gLoc.uTint, entry.tint[0], entry.tint[1], entry.tint[2], entry.tint[3]);
      gl.uniform3f(this.gLoc.uLight, entry.light[0], entry.light[1], entry.light[2]);
      gl.uniform2f(this.gLoc.uLightDir, this.lightDir[0], this.lightDir[1]);
      gl.uniform1f(this.gLoc.uIridescence, entry.iridescence);
      gl.uniform3f(this.gLoc.uPointerGlow, entry.glowLocal[0], entry.glowLocal[1], glowStrength);
      gl.uniform3f(this.gLoc.uShadow, entry.shadow[0], entry.shadow[1], entry.shadow[2]);
      gl.uniform4f(this.gLoc.uFlags, entry.flags[0], entry.flags[1], entry.flags[2], entry.flags[3]);
      gl.uniform1f(this.gLoc.uOpacity, entry.opacity);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    render(now) {
      if (!this.supported || !this.pxW || !this.pxH) return;
      const gl = this.gl;
      const timeSec = (now - this.startTime) * 0.001;

      // Smoothly interpolate dynamic key light direction
      this.lightDir[0] += (this.targetLightDir[0] - this.lightDir[0]) * 0.1;
      this.lightDir[1] += (this.targetLightDir[1] - this.lightDir[1]) * 0.1;
      const lLen = Math.hypot(this.lightDir[0], this.lightDir[1]) || 1;
      this.lightDir[0] /= lLen;
      this.lightDir[1] /= lLen;

      const needsAnimatedBg = this.animated || this.scene === 'aurora' || this.scene === 'prism' || (this.sweep && this.sweep.active);
      if (this.dirtyBackdrop || needsAnimatedBg) {
        this._updateBackdrop(timeSec);
      }

      const stageRect = this.stageEl.getBoundingClientRect();
      const layer0 = [];
      const layer1 = [];
      for (const entry of this.surfaces.values()) {
        if (entry.layer >= 1) layer1.push(entry);
        else layer0.push(entry);
      }
      const byOrder = (a, b) => (a.order - b.order) || (a._seq - b._seq);
      layer0.sort(byOrder);
      layer1.sort(byOrder);

      const hasLayer1 = layer1.length > 0;

      // Pass 1: Render backdrop + Layer 0 glass surfaces into stageFBO (if Layer 1 exists) or screen directly
      gl.bindFramebuffer(gl.FRAMEBUFFER, hasLayer1 ? this.stageFBO : null);
      gl.viewport(0, 0, this.pxW, this.pxH);
      gl.disable(gl.BLEND);
      gl.useProgram(this.blitProg);
      gl.bindVertexArray(this.vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.backdropTex);
      gl.uniform1i(this.blitLoc.uTex, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Draw Layer 0 surfaces sampling backdropTex
      if (layer0.length > 0) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(this.glassProg);
        for (const entry of layer0) {
          this._drawSurface(entry, stageRect, this.backdropTex);
        }
      }

      // Pass 2: If Layer 1 exists (e.g. lenses, active tab pill, switch droplets, modals),
      // blit stageFBO -> screen, generate mipmaps on stageTex, and draw Layer 1 refracting Layer 0!
      if (hasLayer1) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, this.pxW, this.pxH);
        gl.disable(gl.BLEND);
        gl.useProgram(this.blitProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.stageTex);
        gl.uniform1i(this.blitLoc.uTex, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.bindTexture(gl.TEXTURE_2D, this.stageTex);
        gl.generateMipmap(gl.TEXTURE_2D);

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(this.glassProg);
        for (const entry of layer1) {
          this._drawSurface(entry, stageRect, this.stageTex);
        }
      }

      // Track FPS
      this.frameCount++;
      if (now - this.lastFpsCheck >= 500) {
        this.fps = Math.round((this.frameCount * 1000) / (now - this.lastFpsCheck));
        this.frameCount = 0;
        this.lastFpsCheck = now;
        if (this.onFps) this.onFps(this.fps);
      }
    }

    _loop() {
      if (this.destroyed) return;
      requestAnimationFrame((now) => {
        if (this.visible && !document.hidden) {
          this.render(now);
        }
        this._loop();
      });
    }

    destroy() {
      this.destroyed = true;
      this._ro?.disconnect();
      this._io?.disconnect();
    }
  }

  /**
   * Underdamped Harmonic Spring Solver (Apple-like tactile bounce physics)
   */
  class Spring {
    constructor(initial = 0, stiffness = 260, damping = 22) {
      this.value = initial;
      this.target = initial;
      this.velocity = 0;
      this.stiffness = stiffness;
      this.damping = damping;
    }

    step(dt) {
      const clampedDt = Math.min(dt, 0.032);
      const force = -this.stiffness * (this.value - this.target);
      const damp = -this.damping * this.velocity;
      this.velocity += (force + damp) * clampedDt;
      this.value += this.velocity * clampedDt;
      return this.value;
    }

    impulse(v) {
      this.velocity += v;
    }

    snap(v) {
      this.value = v;
      this.target = v;
      this.velocity = 0;
    }
  }

  global.LiquidGlassEngine = {
    Stage: LiquidGlassStage,
    Spring,
    PRESETS,
  };
})(window);
