'use strict';
// The GPU stage. The game still draws pixel art with a 2D canvas, but onto three
// layers instead of the page:
//   scene  320x180, everything that light falls on (floor, blocks, bugs, the hero)
//   fx     320x180, everything that makes light (bullets, flames, sparks, warnings)
//   ui     the HUD, menus and text, at the screen's own resolution, over the rest
// present() then lights the scene with WebGL2 and draws it at full resolution: soft
// dynamic lights with shadows, ambient occlusion, relief from the art's own shading,
// water, fog, light shafts, bloom, shock waves and a colour grade per place.
// Without WebGL2, or with the graphics setting on CLASSIC, scene and fx are one
// layer, shown as it is, and the game draws its older 2D lighting itself (GFX.on).
//
// Positions are in art pixels with y down. The scene is drawn with the camera
// rounded to whole pixels; the rest of the camera's position goes to the last pass,
// so scrolling is smooth while the art stays on its grid.
const GFX = (() => {
  const W = 320;
  const H = 180;
  const MODES = ['HIGH', 'LOW', 'CLASSIC'];
  const MAX_LIGHTS = 44;
  const MAX_BOXES = 24; // occluders the ambient pass takes; each light takes LIGHT_BOXES
  const LIGHT_BOXES = 10;
  const MAX_CIRCLES = 24;
  const LIGHT_CIRCLES = 10;
  const MAX_WAVES = 4;
  const MAX_BACKING = 2560; // widest the page is drawn, in device pixels

  const layer = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    return g;
  };
  const sceneCtx = layer(W, H);
  const fxCtx = layer(W, H);
  const groundCtx = layer(W, H); // the scene before anything stands on it (snapGround)
  const uiCtx = layer(W, H);
  uiCtx.canvas.id = 'ui';

  let view = null; // the page's canvas
  let gl = null;
  let flat = null; // its 2D context, when there is no WebGL2
  let lost = false;
  let mode = 'HIGH';
  let chosen = false; // the player picked the mode, so it is never lowered for them
  let prog = {};
  let tex = {};
  let fbo = {};
  let hdr = false;
  let maskSrc = null; // the canvas the material mask was last taken from
  let scale = 1; // device pixels per art pixel

  // ------------------------------------------------------------ shaders
  const VS = `#version 300 es
  void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0., 1.); }`;

  const COMMON = `#version 300 es
  precision highp float;
  precision highp int;
  const vec2 SIZE = vec2(320., 180.);
  uniform float uTime;
  uniform vec2 uCam;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { return noise(p) * .53 + noise(p * 2.03 + 7.1) * .27 + noise(p * 4.1 + 3.7) * .2; }
  float luma(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
  `;

  // Fog, light shafts, caustics and the canopy's dapple, at the art's resolution.
  const ATMO_FS = COMMON + `
  uniform vec4 uFog;   // drift x, drift y, scale, contrast
  uniform vec4 uBeam;  // slant, width, speed, strength
  uniform vec2 uGobo;  // scale, how much of the light it takes
  out vec4 o;
  void main() {
    vec2 p = gl_FragCoord.xy, w = p + uCam;
    vec2 d = uFog.xy * uTime;
    float f = fbm((w + d) * uFog.z + fbm((w - d * .6) * uFog.z * 1.7) * 1.4);
    f = smoothstep(.5 - uFog.w, .5 + uFog.w, f);
    float x = w.x - uCam.x * .45 + (p.y + uCam.y * .4) * uBeam.x;
    float b = noise(vec2(x * uBeam.y, uTime * uBeam.z)) * noise(vec2(x * uBeam.y * 2.7 + 9., uTime * uBeam.z * 1.6));
    b = smoothstep(.22, .75, b) * (1. - .45 * p.y / 180.) * uBeam.w;
    vec2 c = w * .11;
    float n1 = noise(c + vec2(uTime * .5, uTime * .31)), n2 = noise(c * 1.3 - vec2(uTime * .42, -uTime * .2) + 5.);
    float ca = pow(1. - abs(n1 - n2), 9.);
    vec2 sway = vec2(sin(uTime * .5), cos(uTime * .37)) * 3.;
    float g = smoothstep(.36, .62, fbm((w + sway) * uGobo.x));
    o = vec4(f, b, ca, 1. - uGobo.y * (1. - g));
  }`;

  // What both light passes share: relief from the art, and shadows from boxes
  // (blocks and furniture) and circles (bugs and people).
  const SHADOWS = `
  uniform sampler2D uScene;
  uniform sampler2D uGround;
  uniform sampler2D uMask;
  uniform vec2 uMaskSize;
  uniform vec4 uBox[24];
  uniform vec2 uBoxTop[24]; // the top of its art, and how tall its front face is
  uniform int uBoxN;
  uniform vec3 uCir[24];
  uniform int uCirN;
  float hgt(vec2 p) { return luma(texture(uScene, p / SIZE).rgb); }
  vec3 relief(vec2 p, float k) {
    vec2 c = floor(p) + .5;
    float l = hgt(c - vec2(1, 0)), r = hgt(c + vec2(1, 0)), u = hgt(c - vec2(0, 1)), d = hgt(c + vec2(0, 1));
    return normalize(vec3(vec2(l - r, u - d) * k, 1.));
  }
  float standing(vec2 p) { // is this pixel something that stands on the floor?
    vec2 q = (floor(p) + .5) / SIZE;
    vec3 s = texture(uScene, q).rgb, g = texture(uGround, q).rgb;
    return step(.02, distance(s, g)) * step(.05, distance(s, g * .72));
  }
  float water(vec2 p) {
    return texture(uMask, (floor(p) + .5 + uCam) / uMaskSize).r;
  }
  float chord(vec2 a, vec2 b, vec4 q) { // how much of a to b runs through a box
    vec2 d = b - a;
    d += vec2(equal(d, vec2(0))) * 1e-4;
    vec2 t1 = (q.xy - a) / d, t2 = (q.zw - a) / d;
    vec2 lo = min(t1, t2), hi = max(t1, t2);
    return max(0., min(min(hi.x, hi.y), 1.) - max(max(lo.x, lo.y), 0.)) * length(d);
  }
  bool onBox(vec2 p, int i) { // on the art of a box, which doesn't shade itself
    vec4 q = uBox[i];
    return p.x > q.x - .5 && p.x < q.z + .5 && p.y > uBoxTop[i].x && p.y < q.w + .5;
  }
  float shade(vec2 p, vec2 from, float soft, float reach) {
    float s = 1.;
    for (int i = 0; i < uBoxN; i++) {
      if (onBox(p, i)) continue;
      s *= 1. - smoothstep(0., soft, chord(p, from, uBox[i]));
    }
    vec2 d = from - p;
    float dd = max(dot(d, d), 1e-3);
    for (int i = 0; i < uCirN; i++) {
      vec3 c = uCir[i];
      vec2 e = c.xy - p;
      if (length((e - vec2(0, c.z * .9)) * vec2(1., .8)) < c.z * 1.55) continue;
      float t = dot(e, d) / dd;
      if (t < 0. || t > 1.) continue;
      s *= 1. - .75 * smoothstep(c.z * 1.05, c.z * .35, length(e - d * t)) * smoothstep(c.z * reach, c.z, length(e));
    }
    return s;
  }
  // Blocks have a front face, which looks toward the bottom of the screen.
  vec3 facing(vec2 p, vec3 n) {
    for (int i = 0; i < uBoxN; i++) {
      if (uBoxTop[i].y > 0. && onBox(p, i) && p.y > uBox[i].w - uBoxTop[i].y) return normalize(n + vec3(0., 1.5, -.35));
    }
    return n;
  }
  `;

  // The light everything gets: ambient, darkened in corners and round the foot of
  // things, plus the sun (or moon) with its long shadows. a holds the sheen.
  const BASE_FS = COMMON + SHADOWS + `
  uniform sampler2D uAtmo;
  uniform vec3 uAmb;
  uniform vec3 uSun;
  uniform vec2 uSunDir; // where its shadows fall, and how long they are
  uniform vec4 uRoom;   // the walls, in screen pixels
  uniform float uRelief;
  uniform float uRes;
  out vec4 o;
  void main() {
    vec2 p = gl_FragCoord.xy / uRes;
    vec3 n = relief(p, uRelief);
    float st = standing(p), ao = 1.;
    for (int i = 0; i < uBoxN; i++) {
      if (onBox(p, i)) continue;
      vec4 q = uBox[i];
      vec2 d = max(max(q.xy - p, p - q.zw), 0.);
      ao *= 1. - .5 * smoothstep(11., 0., length(d)) * (1. - .6 * st);
    }
    if (st < .5) for (int i = 0; i < uCirN; i++) {
      vec3 c = uCir[i];
      ao *= 1. - .5 * smoothstep(c.z * 1.7, c.z * .2, length((p - c.xy - vec2(0, c.z * .55)) * vec2(1., 1.7)));
    }
    vec2 e = min(p - uRoom.xy, uRoom.zw - p);
    ao *= mix(.55, 1., smoothstep(-2., 22., min(e.x, e.y)));
    float gobo = texture(uAtmo, p / SIZE).a;
    vec3 l = uAmb * ao * (.8 + .2 * n.z + .16 * dot(n.xy, vec2(-.6, -.8)));
    if (uSun.r + uSun.g + uSun.b > 0.) {
      vec3 f = facing(p, n);
      vec3 s = normalize(vec3(-uSunDir, 16.));
      l += uSun * max(dot(f, s), 0.) * shade(p, p - uSunDir, 5., 4.5) * mix(1., ao, .5);
    }
    o = vec4(l * mix(.5 + .5 * gobo, gobo, .6), 0.);
  }`;

  // One light. Drawn additively over the box it reaches.
  const LIGHT_FS = COMMON + SHADOWS + `
  uniform vec3 uPos;    // x, y and height
  uniform vec4 uColor;  // colour, reach
  uniform float uRelief;
  uniform float uGloss;
  uniform float uRes;
  uniform bool uCast;
  out vec4 o;
  void main() {
    vec2 p = gl_FragCoord.xy / uRes;
    vec2 d = uPos.xy - p;
    float k = length(d * vec2(1., 1.18)) / uColor.a;
    if (k >= 1.) discard;
    float a = 1. - k * k;
    a *= a * (.55 + .45 / (1. + 9. * k * k));
    float wet = water(p) * (1. - standing(p));
    vec3 n = facing(p, relief(p, uRelief));
    if (wet > .1) {
      vec2 w = (p + uCam) * .22;
      n = normalize(vec3(noise(w + uTime * .7) - .5, noise(w + 9. - uTime * .6) - .5, .9));
    }
    vec3 l = normalize(vec3(d, uPos.z));
    float s = uCast ? shade(p, uPos.xy, 7., 7.) : 1.;
    float diff = .3 + .7 * max(dot(n, l), 0.);
    float sp = pow(max(dot(n, normalize(l + vec3(0, 0, 1.))), 0.), 26.) * mix(uGloss, 1.4, wet);
    o = vec4(uColor.rgb * a * s * diff, a * s * sp * luma(uColor.rgb));
  }`;

  // The lit picture at an art position, used by the bloom and by the last pass.
  const PICTURE = `
  uniform sampler2D uScene;
  uniform sampler2D uFx;
  uniform sampler2D uGround;
  uniform sampler2D uLight;
  uniform sampler2D uAtmo;
  uniform sampler2D uMask;
  uniform vec2 uMaskSize;
  uniform float uPx;     // device pixels per art pixel
  uniform vec4 uFogCol;
  uniform vec3 uBeamCol;
  uniform vec3 uWater;
  uniform float uGlow;   // how much bright, colourful art lights itself
  uniform float uFxGain;
  // Whole art pixels with their edges smoothed over one device pixel, so the art is
  // crisp and even at any window size.
  vec2 texel(vec2 p) {
    vec2 b = floor(p + .5);
    return (b + clamp((p - b) * uPx, -.5, .5)) / SIZE;
  }
  vec3 lin(vec3 c) { return c * c; }
  vec3 picture(vec2 p) {
    vec2 q = (floor(p) + .5) / SIZE;
    vec3 raw = texture(uScene, texel(p)).rgb;
    vec3 s0 = texture(uScene, q).rgb, g0 = texture(uGround, q).rgb;
    float st = step(.02, distance(s0, g0)) * step(.05, distance(s0, g0 * .72));
    vec4 at = texture(uAtmo, p / SIZE);
    vec4 li = texture(uLight, p / SIZE);
    float wet = texture(uMask, (floor(p) + .5 + uCam) / uMaskSize).r * (1. - st);
    if (wet > .1) {
      vec2 w = (p + uCam) * .16;
      vec2 r = vec2(noise(w + uTime * .8), noise(w + 17. - uTime * .7)) - .5;
      raw = mix(raw, texture(uScene, texel(p + r * 3.2)).rgb, wet);
    }
    vec3 alb = lin(raw);
    float mx = max(raw.r, max(raw.g, raw.b)), mn = min(raw.r, min(raw.g, raw.b));
    float self = smoothstep(.6, .98, mx) * smoothstep(.3, .7, (mx - mn) / max(mx, .01)) * uGlow;
    vec3 c = alb * li.rgb;
    c = mix(c, alb * 1.45, self);
    // The upper edge of whatever stands on the floor catches the light behind it.
    if (st > .5) {
      vec2 up = q - vec2(0., 1. / 180.);
      vec3 s1 = texture(uScene, up).rgb, g1 = texture(uGround, up).rgb;
      float edge = 1. - step(.02, distance(s1, g1)) * step(.05, distance(s1, g1 * .72));
      c += li.rgb * edge * .085;
    }
    c += li.a * (.35 + .65 * normalize(li.rgb + .05)) * mix(.16 + alb * .5, uWater, wet);
    c += wet * uWater * at.b * (.15 + .5 * luma(li.rgb));
    float lum = luma(li.rgb);
    c = mix(c, uFogCol.rgb * (.3 + .7 * min(li.rgb, 1.6)), at.r * uFogCol.a * (1. - .7 * st));
    c += uBeamCol * at.g * (.35 + .65 * min(lum, 1.2));
    vec4 f = texture(uFx, texel(p));
    vec3 fl = lin(f.rgb / max(f.a, .001));
    float hot = smoothstep(.45, .95, max(f.r, max(f.g, f.b)) / max(f.a, .001));
    return mix(c, fl * mix(1., uFxGain, hot), f.a);
  }
  `;

  const BRIGHT_FS = COMMON + PICTURE + `
  uniform float uCut;
  out vec4 o;
  void main() {
    vec2 p = gl_FragCoord.xy * 2.;
    vec3 c = picture(p + vec2(-.5, -.5)) + picture(p + vec2(.5, -.5)) + picture(p + vec2(-.5, .5)) + picture(p + vec2(.5, .5));
    c = min(c * .25, 6.);
    float m = max(c.r, max(c.g, c.b));
    o = vec4(c * smoothstep(uCut * .7, uCut * 1.3 + .001, m), 1.);
  }`;
  const DOWN_FS = `#version 300 es
  precision highp float;
  uniform sampler2D uTex;
  uniform vec2 uTexel;
  out vec4 o;
  void main() {
    vec2 u = gl_FragCoord.xy * 2. * uTexel;
    vec2 t = uTexel;
    o = texture(uTex, u) * .36 + (texture(uTex, u + t * vec2(1.5, 1.5)) + texture(uTex, u + t * vec2(-1.5, 1.5)) + texture(uTex, u + t * vec2(1.5, -1.5)) + texture(uTex, u - t * 1.5)) * .16;
  }`;
  const UP_FS = `#version 300 es
  precision highp float;
  uniform sampler2D uTex;
  uniform vec2 uTexel;
  uniform float uGain;
  out vec4 o;
  void main() {
    vec2 u = gl_FragCoord.xy * .5 * uTexel;
    vec2 t = uTexel;
    vec4 c = texture(uTex, u) * .25;
    c += (texture(uTex, u + vec2(t.x, 0)) + texture(uTex, u - vec2(t.x, 0)) + texture(uTex, u + vec2(0, t.y)) + texture(uTex, u - vec2(0, t.y))) * .125;
    c += (texture(uTex, u + t) + texture(uTex, u - t) + texture(uTex, u + vec2(t.x, -t.y)) + texture(uTex, u + vec2(-t.x, t.y))) * .0625;
    o = c * uGain;
  }`;

  const FINAL_FS = COMMON + PICTURE + `
  uniform sampler2D uBloom;
  uniform vec2 uView;
  uniform vec2 uShift;  // the part of the camera the scene was rounded by, plus the shake
  uniform float uBloomGain;
  uniform vec4 uWave[4]; // x, y, radius, strength
  uniform float uDrunk;
  uniform float uSplit;  // colour fringes, in art pixels
  uniform float uBlur;
  uniform float uHurt;
  uniform float uGrey;
  uniform vec4 uTint;    // vignette colour and strength
  uniform vec3 uLift;
  uniform vec3 uGain;
  uniform vec2 uGrade;   // saturation, contrast
  uniform float uExposure;
  out vec4 o;
  vec3 shoulder(vec3 c) { // straight up to .7, then easing toward white
    vec3 k = max(c - .7, 0.);
    return min(c, .7) + .3 * (1. - exp(-k / .3 * .75));
  }
  void main() {
    vec2 uv = gl_FragCoord.xy / uView;
    uv.y = 1. - uv.y;
    vec2 p = uv * SIZE + uShift;
    for (int i = 0; i < 4; i++) {
      if (uWave[i].w <= 0.) continue;
      vec2 d = p - uWave[i].xy;
      float r = length(d);
      float band = (r - uWave[i].z) / 9.;
      p -= d / max(r, 1.) * exp(-band * band) * uWave[i].w;
    }
    if (uDrunk > 0.) p += vec2(sin(p.y * .045 + uTime * 2.6), cos(p.x * .04 + uTime * 1.9)) * 4. * uDrunk;
    p = clamp(p, vec2(.01), SIZE - .01);
    vec3 c = picture(p);
    if (uDrunk > 0.) c = mix(c, picture(clamp(p + vec2(sin(uTime * 2.6) * 6., cos(uTime * 1.9) * 4.), vec2(.01), SIZE - .01)), .32 * uDrunk);
    if (uSplit > .02) {
      vec2 d = (uv - .5) * uSplit * 2.;
      c.r = picture(clamp(p + d, vec2(.01), SIZE - .01)).r;
      c.b = picture(clamp(p - d, vec2(.01), SIZE - .01)).b;
    }
    vec3 b = texture(uBloom, p / SIZE).rgb;
    c = mix(c + b * uBloomGain, b, uBlur);
    c *= uExposure;
    c = shoulder(max(c, 0.));
    c = sqrt(c);
    c = uLift * (1. - c) + c * uGain;
    float y = luma(c);
    c = mix(vec3(y), c, uGrade.x * (1. - uGrey));
    c = mix(c, c * c * (3. - 2. * c), uGrade.y);
    vec2 e = (uv - .5) * vec2(1.02, .96) * 2.;
    float v = smoothstep(.55, 1.5, length(e));
    c = mix(c, uTint.rgb, v * uTint.a);
    c = mix(c, vec3(.6, .04, .09), smoothstep(.75, 1.6, length(e)) * uHurt * .75);
    c += (hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5) / 160.; // hides banding
    o = vec4(c, 1.);
  }`;

  // Shown as it is: the CLASSIC setting.
  const PLAIN_FS = `#version 300 es
  precision highp float;
  uniform sampler2D uScene;
  uniform vec2 uView;
  uniform vec2 uShift;
  uniform float uPx;
  out vec4 o;
  void main() {
    vec2 p = gl_FragCoord.xy / uView;
    p = vec2(p.x, 1. - p.y) * vec2(320., 180.);
    p = clamp(p + uShift, vec2(.01), vec2(319.99, 179.99));
    vec2 b = floor(p + .5);
    o = vec4(texture(uScene, (b + clamp((p - b) * uPx, -.5, .5)) / vec2(320., 180.)).rgb, 1.);
  }`;

  // --------------------------------------------------------------- setup
  function compile(fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('shader: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('program: ' + gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(p, i);
      u[a.name.replace('[0]', '')] = { at: gl.getUniformLocation(p, a.name), type: a.type };
    }
    return { p, u };
  }

  function makeTex(w, h, filter, float) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (float) gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }

  function target(w, h, float) {
    const t = makeTex(w, h, gl.LINEAR, float);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { f, t, w, h };
  }

  function build() {
    hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    if (!hdr) throw new Error('no float targets');
    prog = {
      atmo: compile(ATMO_FS), base: compile(BASE_FS), light: compile(LIGHT_FS), bright: compile(BRIGHT_FS),
      down: compile(DOWN_FS), up: compile(UP_FS), final: compile(FINAL_FS), plain: compile(PLAIN_FS),
    };
    tex = { scene: makeTex(W, H, gl.LINEAR), fx: makeTex(W, H, gl.LINEAR), ground: makeTex(W, H, gl.LINEAR), mask: makeTex(1, 1, gl.NEAREST) };
    fbo = { atmo: target(W, H, false), lightHigh: target(W * 2, H * 2, true), lightLow: target(W, H, true), bloom: [] };
    for (let i = 0; i < 5; i++) fbo.bloom.push(target(W >> (i + 1), Math.ceil(H / 2 ** (i + 1)), true));
    gl.bindVertexArray(gl.createVertexArray());
    maskSrc = null;
  }

  function init(canvas) {
    view = canvas;
    // The page's canvas and the UI over it, in a box of their own.
    const box = document.createElement('div');
    box.style.cssText = 'position:relative;line-height:0';
    view.replaceWith(box);
    box.append(view, uiCtx.canvas);
    uiCtx.canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;image-rendering:auto;box-shadow:none';
    try {
      const m = localStorage.getItem('bugstorm.gfx');
      if (MODES.includes(m)) {
        mode = m;
        chosen = true;
      }
    } catch (err) { /* storage unavailable */ }
    gl = view.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (gl) {
      try {
        build();
      } catch (err) {
        // This GPU can't run it. A canvas keeps its first kind of context, so a fresh one takes over.
        console.warn('BUGSTORM: advanced graphics unavailable.', err.message);
        gl = null;
        const c = view.cloneNode();
        view.replaceWith(c);
        view = c;
      }
    }
    if (gl) {
      view.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        lost = true;
      });
      view.addEventListener('webglcontextrestored', () => {
        try {
          build();
          lost = false;
        } catch (err) { /* stays lost: the UI still draws */ }
      });
    } else {
      flat = view.getContext('2d');
    }
    refresh();
    window.addEventListener('resize', resize);
    resize();
    return view;
  }

  // Fits the window. With WebGL2 the art scales by any amount (the shader keeps it
  // crisp); without it, by whole numbers. The UI layer is drawn at a whole number of
  // device pixels per art pixel, at least as fine as the screen.
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    let s = Math.min(window.innerWidth / W, window.innerHeight / H);
    if (!gl) s = Math.max(1, Math.floor(s));
    s = Math.max(0.5, s);
    const cw = Math.round(W * s);
    const ch = Math.round(H * s);
    view.style.width = cw + 'px';
    view.style.height = ch + 'px';
    const back = Math.min(1, MAX_BACKING / (cw * dpr));
    view.width = Math.max(W, Math.round(cw * dpr * back));
    view.height = Math.max(H, Math.round(ch * dpr * back));
    scale = view.width / W;
    const k = Math.max(1, Math.min(8, Math.ceil(scale - 0.02)));
    uiCtx.canvas.width = W * k;
    uiCtx.canvas.height = H * k;
    uiCtx.hd = k; // text and panels draw finer on a context with hd set
    if (flat) flat.imageSmoothingEnabled = false;
  }

  function refresh() {
    api.on = !!gl && mode !== 'CLASSIC';
    api.mode = gl ? mode : 'CLASSIC';
    api.fx = api.on ? fxCtx : sceneCtx;
    slow = 0;
  }

  function setMode(m, byPlayer = true) {
    mode = m;
    if (byPlayer) {
      chosen = true;
      try {
        localStorage.setItem('bugstorm.gfx', m);
      } catch (err) { /* storage unavailable */ }
    }
    refresh();
  }

  // --------------------------------------------------------------- frame
  let lights = [];
  let boxes = [];
  let circles = [];
  let waves = [];

  function begin() {
    lights = [];
    boxes = [];
    circles = [];
    waves = [];
    for (const c of [sceneCtx, fxCtx, groundCtx]) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      if (c !== groundCtx) c.clearRect(0, 0, W, H);
    }
    const k = uiCtx.hd || 1;
    uiCtx.setTransform(1, 0, 0, 1, 0, 0);
    uiCtx.clearRect(0, 0, W * k, H * k);
    uiCtx.setTransform(k, 0, 0, k, 0, 0);
    uiCtx.globalAlpha = 1;
    uiCtx.imageSmoothingEnabled = false;
  }

  // Remembers the scene as it is now as the bare floor: whatever is drawn on it
  // afterwards stands on it, so it gets an edge light and hides the water.
  function snapGround() {
    if (api.on) groundCtx.drawImage(sceneCtx.canvas, 0, 0);
  }

  // A light, in screen pixels. color: [r, g, b], where 1 is a lamp's full strength.
  // opt.z: its height; opt.cast: it throws shadows (keep these to a handful).
  function light(x, y, r, color, k = 1, opt) {
    if (!api.on || x < -r || y < -r || x > W + r || y > H + r || k <= 0.01) return;
    lights.push({ x, y, r, color, k, z: (opt && opt.z) || 14, cast: !!(opt && opt.cast), rank: r * k * (opt && opt.cast ? 4 : 1) });
  }

  // Something that stops light: a block's footprint, with the y its art starts at and
  // the height of its front face (0 if it has none), or a body.
  function box(x, y, w, h, top = y, front = 0) {
    if (api.on && x < W + 60 && y < H + 60 && x + w > -60 && y + h > -60) boxes.push({ x, y, w, h, top, front });
  }
  function body(x, y, r) {
    if (api.on && x > -20 && y > -20 && x < W + 20 && y < H + 20) circles.push({ x, y, r });
  }

  // A ring that bends the picture as it spreads.
  function wave(x, y, r, k) {
    if (api.on && k > 0 && waves.length < MAX_WAVES) waves.push([x, y, r, k]);
  }

  function use(pr, to, w, h) {
    gl.useProgram(pr.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to);
    gl.viewport(0, 0, w, h);
  }

  function set(pr, vals) {
    let unit = 0;
    for (const k in vals) {
      const u = pr.u[k];
      const v = vals[k];
      if (!u || v.length === 0) continue; // an empty list has its count set to 0
      switch (u.type) {
        case gl.SAMPLER_2D:
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, v);
          gl.uniform1i(u.at, unit++);
          break;
        case gl.FLOAT: gl.uniform1f(u.at, v); break;
        case gl.INT: case gl.BOOL: gl.uniform1i(u.at, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.at, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.at, v); break;
        default: gl.uniform4fv(u.at, v);
      }
    }
  }

  const draw = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

  function upload(t, canvas) {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  }

  const flatBoxes = (list) => ({
    uBox: new Float32Array(list.flatMap((b) => [b.x, b.y, b.x + b.w, b.y + b.h])),
    uBoxTop: new Float32Array(list.flatMap((b) => [b.top, b.front])),
    uBoxN: list.length,
  });
  const flatCircles = (list) => ({ uCir: new Float32Array(list.flatMap((c) => [c.x, c.y, c.r])), uCirN: list.length });

  // The occluders a light can reach, nearest first. It isn't blocked by what it sits
  // on (a table's candle), nor by a body it is held by.
  function near(l) {
    const bs = boxes
      .filter((b) => !(l.x > b.x - 2 && l.x < b.x + b.w + 2 && l.y > b.top - 2 && l.y < b.y + b.h + 2))
      .map((b) => ({ b, d: Math.hypot(Math.max(b.x - l.x, 0, l.x - b.x - b.w), Math.max(b.y - l.y, 0, l.y - b.y - b.h)) }))
      .filter((q) => q.d < l.r).sort((a, b) => a.d - b.d).slice(0, LIGHT_BOXES).map((q) => q.b);
    const cs = circles
      .map((c) => ({ c, d: Math.hypot(c.x - l.x, c.y - l.y) }))
      .filter((q) => q.d < l.r && q.d > q.c.r * 1.6).sort((a, b) => a.d - b.d).slice(0, LIGHT_CIRCLES).map((q) => q.c);
    return { ...flatBoxes(bs), ...flatCircles(cs) };
  }

  // Lowers the quality by itself when the frame rate stays poor, unless the player
  // has picked a mode.
  let slow = 0;
  let lastFrame = 0;
  function watch() {
    const now = performance.now();
    const ms = now - lastFrame;
    lastFrame = now;
    if (chosen || !api.on || ms > 250) return;
    slow = Math.max(0, slow + (ms > 27 ? ms : -ms * 1.5));
    if (slow > 3500) setMode(mode === 'HIGH' ? 'LOW' : 'CLASSIC', false);
  }

  // Lights the scene and puts it on the page. look: the place's settings (see LOOKS in
  // game.js). v: { cam: [x, y] (rounded), shift: [x, y], time, walls (where the place's
  // walls stand: [left, top, right, bottom], for the shade along them), and the effects of
  // the moment: drunk, split, blur, hurt, grey, exposure }.
  function present(look, v) {
    watch();
    if (flat) {
      flat.drawImage(sceneCtx.canvas, 0, 0, view.width, view.height);
      return;
    }
    if (lost || gl.isContextLost()) return;
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    upload(tex.scene, sceneCtx.canvas);
    if (!api.on) {
      use(prog.plain, null, view.width, view.height);
      set(prog.plain, { uScene: tex.scene, uView: [view.width, view.height], uShift: v.shift, uPx: scale });
      draw();
      return;
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    upload(tex.fx, fxCtx.canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    upload(tex.ground, groundCtx.canvas);
    const mask = look.mask || null;
    if (mask !== maskSrc) {
      maskSrc = mask;
      gl.bindTexture(gl.TEXTURE_2D, tex.mask);
      if (mask) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    }
    const high = mode === 'HIGH';
    const shared = { uTime: v.time % 1000, uCam: v.cam, uMask: tex.mask, uMaskSize: mask ? [mask.width, mask.height] : [1, 1] };

    use(prog.atmo, fbo.atmo.f, W, H);
    set(prog.atmo, { ...shared, uFog: look.fog, uBeam: look.beam, uGobo: look.gobo });
    draw();

    const lb = high ? fbo.lightHigh : fbo.lightLow;
    const res = lb.w / W;
    const common = { ...shared, uScene: tex.scene, uGround: tex.ground, uRelief: look.relief, uRes: res };
    use(prog.base, lb.f, lb.w, lb.h);
    set(prog.base, {
      ...common, uAtmo: fbo.atmo.t, uAmb: v.amb || look.amb, uSun: look.sun, uSunDir: look.sunDir,
      uRoom: v.walls ? [v.walls[0] - v.cam[0], v.walls[1] - v.cam[1], v.walls[2] - v.cam[0], v.walls[3] - v.cam[1]] : [-99, -99, 999, 999],
      ...flatBoxes(boxes.slice(0, MAX_BOXES)), ...flatCircles(circles.slice(0, MAX_CIRCLES)),
    });
    draw();

    lights.sort((a, b) => b.rank - a.rank);
    use(prog.light, lb.f, lb.w, lb.h);
    set(prog.light, { ...common, uGloss: look.gloss });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.enable(gl.SCISSOR_TEST);
    for (const l of lights.slice(0, high ? MAX_LIGHTS : 18)) {
      const x0 = Math.max(0, Math.floor((l.x - l.r) * res));
      const y0 = Math.max(0, Math.floor((l.y - l.r) * res));
      const x1 = Math.min(lb.w, Math.ceil((l.x + l.r) * res));
      const y1 = Math.min(lb.h, Math.ceil((l.y + l.r) * res));
      if (x1 <= x0 || y1 <= y0) continue;
      gl.scissor(x0, y0, x1 - x0, y1 - y0);
      const cast = high && l.cast;
      set(prog.light, {
        uPos: [l.x, l.y, l.z], uColor: [l.color[0] * l.k, l.color[1] * l.k, l.color[2] * l.k, l.r], uCast: cast,
        ...(cast ? near(l) : { ...flatBoxes(boxes.filter((b) => b.front).slice(0, LIGHT_BOXES)), uCirN: 0 }),
      });
      draw();
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);

    const pic = {
      ...shared, uScene: tex.scene, uFx: tex.fx, uGround: tex.ground, uLight: lb.t, uAtmo: fbo.atmo.t, uPx: scale,
      uFogCol: look.fogCol, uBeamCol: look.beamCol, uWater: look.water, uGlow: look.glow, uFxGain: 1.8,
    };
    const blur = v.blur || 0;
    const B = fbo.bloom;
    use(prog.bright, B[0].f, B[0].w, B[0].h);
    set(prog.bright, { ...pic, uPx: 1, uCut: blur > 0 ? 0 : look.cut });
    draw();
    for (let i = 1; i < B.length; i++) {
      use(prog.down, B[i].f, B[i].w, B[i].h);
      set(prog.down, { uTex: B[i - 1].t, uTexel: [1 / B[i - 1].w, 1 / B[i - 1].h] });
      draw();
    }
    // Back up, each size added to the one above; blurring instead keeps only the wide ones.
    if (blur <= 0) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
    }
    for (let i = B.length - (blur > 0 ? 3 : 1); i > 0; i--) {
      use(prog.up, B[i - 1].f, B[i - 1].w, B[i - 1].h);
      set(prog.up, { uTex: B[i].t, uTexel: [1 / B[i].w, 1 / B[i].h], uGain: blur > 0 ? 1 : 0.85 });
      draw();
    }
    gl.disable(gl.BLEND);

    use(prog.final, null, view.width, view.height);
    const wv = new Float32Array(MAX_WAVES * 4);
    waves.forEach((w, i) => wv.set(w, i * 4));
    set(prog.final, {
      ...pic, uBloom: B[0].t, uView: [view.width, view.height], uShift: v.shift, uBloomGain: look.bloom, uWave: wv,
      uDrunk: v.drunk || 0, uSplit: v.split || 0, uBlur: blur, uHurt: v.hurt || 0, uGrey: v.grey || 0,
      uTint: look.tint, uLift: look.lift, uGain: look.gain, uGrade: look.grade, uExposure: look.exposure * (v.exposure || 1),
    });
    draw();
  }

  const api = {
    MODES, scene: sceneCtx, fx: sceneCtx, ui: uiCtx,
    on: false, // lights and effects are on; when false the game draws its own 2D ones
    mode: 'CLASSIC',
    get capable() { return !!gl; },
    init, begin, snapGround, light, box, body, wave, present, setMode,
  };
  return api;
})();
