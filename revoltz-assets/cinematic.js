/* =====================================================================
   Revoltz night building, adapted from the original MIT-licensed scene engine.
   Everything on this page is generated at runtime: no photographs,
   no video, no external assets beyond three.js and two subset fonts.
   ===================================================================== */
function startCinematic() {
'use strict';

/* ------------------------------------------------------------ 0 · basics */
const Q      = new URLSearchParams(location.search);
const qs     = (k, d) => { const v = Q.get(k); return v === null ? d : v; };
const qn     = (k, d) => { const v = Q.get(k); return v === null ? d : parseFloat(v); };
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const COARSE = matchMedia('(pointer: coarse)').matches || matchMedia('(hover: none)').matches;
const LOW_MEMORY = Number.isFinite(navigator.deviceMemory) && navigator.deviceMemory <= 4;
const DUST_ENABLED = true;

const clamp  = (v, a, b) => v < a ? a : (v > b ? b : v);
const sat    = v => clamp(v, 0, 1);
const lerp   = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = sat((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
const easeOut= t => 1 - Math.pow(1 - t, 3);
const easeIO = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const TAU    = Math.PI * 2;
/* frame-rate independent damping */
const damp   = (cur, to, rate, dt) => lerp(cur, to, 1 - Math.exp(-rate * dt));

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
/* classic 2-D gradient noise */
function cvs(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const hex = (r, g, b) => 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';

/* stacked, up-scaled value noise — 30× faster than a per-pixel fbm and
   indistinguishable once it is multiplied under a dark base colour */
function texGlow(inner, mid) {
  const S = 256, c = cvs(S, S), x = c.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, inner || 'rgba(255,255,255,1)');
  g.addColorStop(.28, mid || 'rgba(255,255,255,.36)');
  g.addColorStop(.62, 'rgba(255,255,255,.07)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  return c;
}

/* one wisp — a round mote, not a streak. The whole read is a hard bright
   point sitting in a soft halo, so the falloff is deliberately uneven: almost
   all of the light is spent inside the first eighth of the radius and the rest
   is a wide, very faint bloom. A smooth gradient across the full radius gives
   an evenly lit blob with no centre to it. */
function texWisp() {
  const S = 128, c = cvs(S, S), x = c.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0,   'rgba(255,255,255,1)');      /* the point itself */
  g.addColorStop(.07, 'rgba(236,250,250,.92)');
  g.addColorStop(.16, 'rgba(190,230,238,.40)');
  g.addColorStop(.34, 'rgba(132,192,212,.13)');
  g.addColorStop(.62, 'rgba(88,146,172,.035)');
  g.addColorStop(1,   'rgba(70,120,142,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  return c;
}

/* ---------------------------------------------- 3 · the foreground cut-outs
   These are the "transparent PNG" layers: painted at high resolution with
   a ragged alpha edge, then hung in front of the type as real geometry so
   they parallax and sway.                                                */
const canvas = document.getElementById('gl');
/* The layout viewport, not the window. On mobile `innerWidth` follows the
   initial containing block, which can run wider than the visual viewport —
   measured at 437 against a 390 screen — while `clientWidth` tracks what CSS
   actually lays out against. Sizing the canvas from `innerWidth` therefore
   renders a frame wider than the phone shows and drops the right edge of the
   scene off-screen, which is how the wordmark lost its last letter. Every
   size, aspect and pointer mapping below goes through these. */
const vpW = () => document.documentElement.clientWidth  || innerWidth;
const vpH = () => document.documentElement.clientHeight || innerHeight;
let renderer, scene, camera, maxAniso = 1;
const MOBILE = COARSE || vpW() <= 820;
const HI = qs('q', MOBILE || LOW_MEMORY ? 'low' : 'high');
const LOW = HI === 'low';
const WANT_POST    = qs('post', LOW ? '0' : '1') !== '0';
const WANT_SHADOW  = qs('shadow', LOW ? '0' : '1') !== '0';
const DEFAULT_DPR  = LOW_MEMORY ? 1.25 : (MOBILE ? 1.5 : 1.8);
const DPR_CAP      = Math.min(2, Math.max(.75, qn('dpr', DEFAULT_DPR) || DEFAULT_DPR));
/* the renderer trades resolution for frame rate on its own — the scene is
   fill-bound (five big alpha-blended veils plus a bloom chain), so pixels
   are the only knob worth turning on unknown hardware */
const PERF = { scale: 1, acc: 0, n: 0, locked: qs('adapt', '1') === '0', post: WANT_POST, shadows: WANT_SHADOW, simplified: false };

function initGL() {
  if (qs('nogl', '0') !== '0' || !window.THREE) throw new Error('webgl disabled');
  const webgl2 = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: LOW ? 'low-power' : 'high-performance' });
  if (!webgl2) throw new Error('WebGL2 unavailable');
  renderer = new THREE.WebGLRenderer({ canvas: canvas, context: webgl2, antialias: true, alpha: false, powerPreference: LOW ? 'low-power' : 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, DPR_CAP));
  /* updateStyle stays on: the stylesheet sizes the canvas at 100% of the
     initial containing block, which is the very box that runs wide on a
     phone. Writing the CSS size in pixels pins the element to the layout
     viewport the buffer was built for. */
  renderer.setSize(vpW(), vpH(), true);
  renderer.outputEncoding = WANT_POST ? THREE.LinearEncoding : THREE.sRGBEncoding;
  renderer.toneMapping = WANT_POST ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setClearColor(0x071018, 1);
  if (WANT_SHADOW) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; }
  maxAniso = renderer.capabilities.getMaxAnisotropy();
  scene = new THREE.Scene();
    /* Density puts the hall back in the air; the colour is what decides how
     dark it is back there. At this depth most of the building's pixel is
     fog rather than its own material — darkening the timber and the tiles
     moved the hall by 0.18 of a luminance unit, the fog colour moves it
     properly. And it reaches by distance, so the foreground does not
     follow it down. */
  scene.fog = new THREE.FogExp2(0x071018, 0.012);
  scene.background = new THREE.Color(0x071018);
  camera = new THREE.PerspectiveCamera(36, vpW() / vpH(), .35, 220);
  scene.add(camera);
}

function tx(canvasEl, o) {
  o = o || {};
  const t = new THREE.CanvasTexture(canvasEl);
  t.wrapS = t.wrapT = o.wrap || THREE.ClampToEdgeWrapping;
  if (o.repeat) t.repeat.set(o.repeat[0], o.repeat[1]);
  t.anisotropy = Math.min(o.aniso || 8, maxAniso);
  if (o.srgb !== false) t.encoding = THREE.sRGBEncoding;
  t.needsUpdate = true;
  return t;
}
/* HDR-bright emitters: values above 1 survive because the scene is rendered
   into a half-float buffer, and they are what the bloom feeds on */
const hdr = (r, g, b) => new THREE.Color().setRGB(r, g, b);

/* A {map, normal, rough} set hung on a standard material at one tiling. The
   colour is a multiplier on an already-dark albedo, so it is how a shared
   board or block library is re-tinted per use rather than regenerated.
   roughness stays at 1: the map carries the variation, and anything less
   scales the whole surface toward a polish it should not have. */
/* ========================================================== 5 · the world */
const WORLD = {};                 /* named handles the page can animate */

function addAtriumDust() {
  if (!DUST_ENABLED || REDUCE || WORLD.dust || !scene) return;
  const count = MOBILE ? 20 : 32, random = mulberry32(0xd157);
  const positions = new Float32Array(count * 3);
  const baseX = new Float32Array(count), baseY = new Float32Array(count), baseZ = new Float32Array(count);
  const speed = new Float32Array(count), phase = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const k = i * 3;
    baseX[i] = -7 + random() * 14;
    baseY[i] = 1.2 + random() * 7.2;
    baseZ[i] = -22 + random() * 13;
    speed[i] = .08 + random() * .12;
    phase[i] = random() * TAU;
    positions[k] = baseX[i]; positions[k + 1] = baseY[i]; positions[k + 2] = baseZ[i];
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color:0xffc98d, size:MOBILE ? .019 : .025, transparent:true, opacity:MOBILE ? .18 : .25, depthWrite:false
  });
  const dust = new THREE.Points(geometry, material);
  dust.frustumCulled = false;
  dust.userData = {baseX, baseY, baseZ, speed, phase};
  scene.add(dust);
  WORLD.dust = dust;
}

function updateAtriumDust() {
  const dust = WORLD.dust;
  if (!dust) return;
  const {baseX, baseY, baseZ, speed, phase} = dust.userData;
  const positions = dust.geometry.attributes.position.array;
  for (let i = 0; i < baseX.length; i++) {
    const k = i * 3, lift = (clock * speed[i] + phase[i] / TAU) % 1;
    positions[k] = baseX[i] + Math.sin(clock * .34 + phase[i]) * .16;
    positions[k + 1] = baseY[i] + lift * .72;
    positions[k + 2] = baseZ[i] + Math.cos(clock * .27 + phase[i]) * .12;
  }
  dust.geometry.attributes.position.needsUpdate = true;
}

function disposeAtriumDust() {
  if (!WORLD.dust) return;
  scene?.remove(WORLD.dust);
  WORLD.dust.geometry.dispose();
  WORLD.dust.material.dispose();
  WORLD.dust = null;
}

function buildWordmark() {
  /* The word is set to the frame width, so a short word is a *taller* word.
     Four letters at the old tracking put a 400-pixel cap height across the
     scene; the letters are spaced out instead, which keeps the type edge to
     edge while the caps come back down to the height of the headline block. */
  const SZ = 320, TRACK = .055, PAD = 26;
  const m = cvs(4, 4).getContext('2d');
  m.font = '600 ' + SZ + 'px Onest, sans-serif';
  m.textBaseline = 'alphabetic'; m.textAlign = 'left';
  const word = 'REVOLTZ', gl = [];
  let pen = 0, ascMax = 0, descMax = 0, xMin = 1e9, xMax = -1e9;
  for (const ch of word) {
    const t = m.measureText(ch);
    const g = { ch: ch, adv: t.width, asc: t.actualBoundingBoxAscent, desc: t.actualBoundingBoxDescent,
                l: t.actualBoundingBoxLeft, r: t.actualBoundingBoxRight, pen: pen };
    gl.push(g);
    ascMax = Math.max(ascMax, g.asc); descMax = Math.max(descMax, g.desc);
    xMin = Math.min(xMin, pen - g.l); xMax = Math.max(xMax, pen + g.r);
    pen += t.width + TRACK * SZ;
  }
  const group = new THREE.Group();
  WORD.glyphs = [];
  gl.forEach((g, i) => {
    const cw = Math.ceil(g.l + g.r) + PAD * 2, chh = Math.ceil(g.asc + g.desc) + PAD * 2;
    const c = cvs(cw, chh), x = c.getContext('2d');
    x.font = '600 ' + SZ + 'px Onest, sans-serif';
    x.textBaseline = 'alphabetic'; x.textAlign = 'left';
    /* the vertical wash is baked per glyph so the whole word shares one ramp */
    const gy0 = PAD + g.asc - ascMax, gy1 = PAD + g.asc + descMax * .4;
    const grad = x.createLinearGradient(0, gy0, 0, gy1);
    grad.addColorStop(0, '#f3fff1');
    grad.addColorStop(.42, '#d3ead8');
    grad.addColorStop(.68, '#acc4ae');
    grad.addColorStop(1, '#5d866d');
    x.fillStyle = grad;
    x.fillText(g.ch, PAD + g.l, PAD + g.asc);

    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(cw, chh),
      new THREE.MeshBasicMaterial({ map: tx(c, { aniso: 16 }), transparent: true,
        depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, opacity: 1 }));
    mesh.position.set(g.pen + (g.r - g.l) / 2, (g.asc - g.desc) / 2 + (PAD - PAD) , 0);
    mesh.position.y = (g.asc - g.desc) / 2;
    mesh.renderOrder = 12;
    mesh.layers.set(2);
    const depth = new THREE.Mesh(mesh.geometry, mesh.material.clone());
    depth.material.color.set('#42664f');
    depth.position.set(5, -6, -19);
    depth.renderOrder = 11;
    depth.layers.set(2);
    mesh.add(depth);
    mesh.userData.depth = depth;
    mesh.frustumCulled = false;
    mesh.userData.baseY = mesh.position.y;
    group.add(mesh);
    WORD.glyphs.push(mesh);
  });
  scene.add(group);
  WORD.group = group;
  WORD.ink = { xMin: xMin, xMax: xMax, cx: (xMin + xMax) / 2, w: xMax - xMin, asc: ascMax };
}
const WORD = { glyphs: [], group: null, ink: null, reveal: 0 };

/* --------------------------------------------------------- atmospherics */
const WISP_D = 3.4;
const WISP = { list: [], i: 0, acc: 0, ex: 0, ey: 0, lx: 0, ly: 0, idle: 0, seen: false };
function buildWisps() {
  if (COARSE) return;
  /* The motes are round, so nothing here is oriented: no per-particle angle,
     no rotated lookup. They are also small — a few pixels of core inside a
     faint halo — which is what lets the count go up without the additive fill
     that a screenful of big sprites costs. */
  const N = LOW ? 90 : 190;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(N), 1));
  g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(N), 1));
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uTex: { value: tx(texWisp()) }, uPx: { value: vpH() } },
    transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, depthTest: false, fog: false,
    vertexShader:
      'attribute float aA; attribute float aS;\n' +
      'uniform float uPx; varying float vA;\n' +
      'void main(){ vA = aA;\n' +
      ' vec4 mv = modelViewMatrix * vec4(position,1.0);\n' +
      ' gl_PointSize = uPx * aS / max(-mv.z, 0.4);\n' +
      ' gl_Position = projectionMatrix * mv; }',
    fragmentShader:
      'uniform sampler2D uTex; varying float vA;\n' +
      'void main(){ if (vA <= 0.0) discard;\n' +
      ' vec4 t = texture2D(uTex, gl_PointCoord);\n' +
      ' gl_FragColor = vec4(t.rgb, t.a * vA); }'
  }));
  pts.frustumCulled = false; pts.renderOrder = 9;
  pts.layers.set(1);                    /* near the lens: never in the mirror */
  camera.add(pts);
  WISP.mesh = pts;
  for (let i = 0; i < N; i++) WISP.list.push({ life: 0, max: 1, vx: 0, vy: 0, sz: 0, ph: 0 });
}
/* the pointer, in camera space, on the plane the trail hangs on */
function wispPoint(nx, ny) {
  const hh = Math.tan(camera.fov * Math.PI / 360) * WISP_D;
  return [nx * hh * camera.aspect, ny * hh];
}
function updateWisps(dt) {
  if (!WISP.mesh) return;
  const g = WISP.mesh.geometry;
  const P = g.attributes.position.array, A = g.attributes.aA.array;
  const S = g.attributes.aS.array;
  const L = WISP.list, N = L.length;

  const pt = wispPoint(RIG.tmx, RIG.tmy);
  if (!WISP.seen) { WISP.ex = WISP.lx = pt[0]; WISP.ey = WISP.ly = pt[1]; WISP.seen = true; }
  /* the emitter trails the pointer slightly, which is what gives the drift
     its lag on a fast flick instead of snapping rigidly to the cursor */
  WISP.ex = damp(WISP.ex, pt[0], 16, dt);
  WISP.ey = damp(WISP.ey, pt[1], 16, dt);

  const dx = WISP.ex - WISP.lx, dy = WISP.ey - WISP.ly;
  const moved = Math.hypot(dx, dy);
  const ang = moved > 1e-5 ? Math.atan2(dy, dx) : 0;
  const spawn = (x, y, a, weak) => {
    const i = WISP.i; WISP.i = (i + 1) % N;      /* slot and state must pair:
       advancing first would put the position in the next slot and the life in
       this one, and every mote appears where the one before it started */
    const w = L[i], k = i * 3;
    /* The plane the trail hangs on is only about 2.2 units tall, so the
       scatter has to be read against that: a few hundredths of a unit is a
       thread stitched to the cursor, not a drift of motes. */
    P[k] = x + (Math.random() + Math.random() - 1) * .30;
    P[k + 1] = y + (Math.random() + Math.random() - 1) * .30;
    P[k + 2] = -WISP_D + (Math.random() - .5) * .9;
    w.life = 0; w.max = (weak ? 2.1 : 1.45) + Math.random() * 1.3;
    w.vx = -Math.cos(a) * .09 + (Math.random() - .5) * .38;
    w.vy = -Math.sin(a) * .09 + (Math.random() - .5) * .32 + .02;
    w.sz = (weak ? .018 : .024) + Math.random() * .026;
    w.ph = Math.random() * TAU;
  };

  WISP.acc += moved;
  const STEP = .030;
  let guard = 0;
  while (WISP.acc >= STEP && guard++ < 14) {
    WISP.acc -= STEP;
    /* lay each one at the distance along the segment it is actually owed, so a
       flick draws a spaced-out line instead of a clump at one end of it */
    const t = moved > 1e-6 ? Math.min(1, guard * STEP / moved) : 0;
    spawn(WISP.lx + dx * t, WISP.ly + dy * t, ang, false);
  }
  /* the faintest breath when the hand is still, so the cursor keeps an aura.
     Rarely, and barely buoyant: emit often here and a stationary pointer
     grows a permanent column of smoke up the middle of the frame. */
  WISP.idle += dt;
  if (WISP.idle > .42) { WISP.idle = 0; spawn(WISP.ex, WISP.ey, Math.random() * TAU, true); }
  WISP.lx = WISP.ex; WISP.ly = WISP.ey;

  for (let i = 0; i < N; i++) {
    const w = L[i], k = i * 3;
    if (w.life >= w.max) { A[i] = 0; continue; }
    w.life += dt;
    const u = w.life / w.max;
    /* curl, so the drift frays rather than blowing along one straight line */
    P[k]     += (w.vx + Math.sin(clock * 1.3 + w.ph) * .17) * dt;
    P[k + 1] += (w.vy + Math.cos(clock * 1.1 + w.ph * 1.7) * .14) * dt;
    /* light damping: they have to coast to carry the scatter outward, where
       the old rate stopped every mote within a tenth of a unit of its spawn */
    w.vx *= 1 - .5 * dt; w.vy = w.vy * (1 - .5 * dt) + .022 * dt;    /* it rises */
    A[i] = smooth(0, .12, u) * (1 - smooth(.22, 1, u)) * .9;
    S[i] = w.sz * (1 + u * .55);       /* a mote softens, it does not swell */
  }
  g.attributes.position.needsUpdate = true;
  g.attributes.aA.needsUpdate = true;
  g.attributes.aS.needsUpdate = true;
}

/* ====================================================== cloth · the plates
   Canvas UI's Cloth, ported off React and off the experimental html-in-canvas
   path it ships with. That path exists so the effect can hang arbitrary live
   HTML on the fabric — it captures the subtree with drawElementImage(), which
   is Chrome-behind-a-flag only, and the component falls back to a flat render
   everywhere else.

   Here the fabric only ever carries a still, so the capture is not needed at
   all: the plate is drawn cover-cropped into a 2-D canvas with the card's own
   two scrims baked on, and that canvas is uploaded straight to the texture.
   The simulation, both shader passes and the option set are the component's,
   unchanged. The result is that the effect runs in every WebGL2 browser
   rather than one flag.

   The grid is the component's 96 squared. Three of these on one page is a
   third of a million cell updates a second, so each one hard-stops when its
   card exits the viewport and again once the wind dies and the fabric has
   settled — both already in the component, and both load-bearing here. */
const CLOTH_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aGrid;
layout(location = 1) in vec4 aData;
layout(location = 2) in vec2 aOffset;
uniform vec2 uRes; uniform vec2 uOut; uniform float uBleed; uniform float uFocal;
out vec2 vUv; out vec3 vNormal; out float vFold; out vec2 vLocal;
void main () {
  vUv = aGrid;
  float z = aData.x;
  vec2 nxy = aData.yz;
  vNormal = vec3(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.04)));
  vFold = aData.w;
  vLocal = aGrid * uRes;
  vec2 px = vLocal + aOffset + vec2(uBleed);
  vec2 ndc = (px / uOut) * 2.0 - 1.0;
  ndc.y = -ndc.y;
  float w = (uFocal - z) / uFocal;
  gl_Position = vec4(ndc, -z / uFocal, w);
}`;
const CLOTH_SDF = `
float fabricDist (vec2 p, vec2 size, float radius) {
  vec2 half_ = size * 0.5;
  float r = min(radius, min(half_.x, half_.y));
  vec2 q = abs(p - half_) - (half_ - vec2(r));
  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r;
}`;
const CLOTH_FRAG = `#version 300 es
precision highp float;
in vec2 vUv; in vec3 vNormal; in float vFold; in vec2 vLocal;
out vec4 outColor;
uniform sampler2D uContent; uniform float uMaxX; uniform float uLight;
uniform float uSheen; uniform vec3 uBacking; uniform vec2 uRes;
uniform float uRadius; uniform float uDark; uniform float uEdge;
${CLOTH_SDF}
void main () {
  vec2 uv = clamp(vUv, vec2(0.001), vec2(uMaxX - 0.001, 0.999));
  vec4 tex = texture(uContent, uv);
  vec3 fabric = mix(uBacking, tex.rgb, tex.a);
  vec3 n = normalize(vNormal);
  vec3 lightDir = normalize(vec3(-0.3, 0.42, 0.86));
  float diffFlat = 0.58 + 0.42 * lightDir.z;
  float diff = 0.58 + 0.42 * dot(n, lightDir);
  float shade = mix(1.0, (diff / diffFlat) * vFold, uLight);
  vec3 lit = fabric * shade;
  vec3 halfway = normalize(lightDir + vec3(0.0, 0.0, 1.0));
  float specFlat = pow(halfway.z, 34.0);
  float spec = max(pow(max(dot(n, halfway), 0.0), 34.0) - specFlat, 0.0) / (1.0 - specFlat);
  lit += uSheen * spec * mix(vec3(1.0), fabric, 0.35);
  float broadFlat = pow(halfway.z, 6.0);
  float broad = max(pow(max(dot(n, halfway), 0.0), 6.0) - broadFlat, 0.0) / (1.0 - broadFlat);
  lit += uDark * uLight * 0.3 * broad * vec3(1.0);
  float d = fabricDist(vLocal, uRes, uRadius);
  float hemT = smoothstep(0.0, 6.0, -d);
  lit *= mix(1.0, mix(0.93, 1.0, hemT), uLight * (1.0 - uDark));
  lit += vec3(uDark * uLight * 0.08 * (1.0 - hemT));
  /* The card's outline, drawn here rather than as a rule on the box: off the
     same distance field that cuts the fabric out, so it rides every fold,
     takes the perspective with it and rounds itself on the corners. A CSS
     outline can only ever trace the flat rectangle the cloth has left. */
  /* A hairline: the band is under a pixel wide and pulled tight against the
     cut, so it reads as an edge on the fabric rather than a drawn stroke. */
  float rim = smoothstep(1.05, 0.2, abs(d + 0.7));
  lit += rim * uEdge * vec3(0.874, 0.906, 0.878);

  float alpha = clamp(0.5 - d, 0.0, 1.0);
  outColor = vec4(clamp(lit, 0.0, 1.0), 1.0) * alpha;
}`;
const CLOTH_SHADOW_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aGrid;
layout(location = 1) in vec4 aData;
layout(location = 2) in vec2 aOffset;
uniform vec2 uRes; uniform vec2 uOut; uniform float uBleed;
out vec2 vLocal; out float vLift;
void main () {
  float z = aData.x;
  vLift = z;
  vLocal = aGrid * uRes;
  vec2 px = vLocal + aOffset + vec2(uBleed) + vec2(10.0, 14.0) + vec2(0.3, 0.42) * z;
  vec2 ndc = (px / uOut) * 2.0 - 1.0;
  ndc.y = -ndc.y;
  gl_Position = vec4(ndc, 0.0, 1.0);
}`;
const CLOTH_SHADOW_FRAG = `#version 300 es
precision highp float;
in vec2 vLocal; in float vLift;
out vec4 outColor;
uniform float uShadow; uniform vec2 uRes; uniform float uRadius; uniform float uDark;
${CLOTH_SDF}
void main () {
  float d = fabricDist(vLocal, uRes, uRadius);
  float a = uShadow * smoothstep(0.0, 30.0, -d);
  a *= mix(1.0, 0.55, clamp(vLift / 50.0, 0.0, 1.0));
  a *= mix(1.0, 0.55, uDark);
  outColor = vec4(vec3(uDark) * a, a);
}`;

const CL_SEG = 96, CL_NODES = CL_SEG + 1, CL_DT = 1 / 120;
const CL_WAVE = 30, CL_STIFF = 0.55, CL_GAIN = 5.0, CL_BLEED = 48;
const CLOTH_DEFAULTS = {
  pin: 'top', wind: 3, speed: .5, amplitude: 30, drape: 40, brush: 2.05,
  brushSize: 150, damping: 1, light: .5, sheen: .1, shadow: .25,
  cornerRadius: 20, backing: 'auto', perspective: 1200
};

const POST = { levels: [] };
const QUAD_VS = 'varying vec2 vUv;\nvoid main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

function initPost() {
  POST.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  POST.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
  POST.quad.frustumCulled = false;
  POST.qScene = new THREE.Scene(); POST.qScene.add(POST.quad);
  POST.up = new THREE.ShaderMaterial({
    uniforms: { tS: { value: null }, uAmt: { value: 1 } }, vertexShader: QUAD_VS,
    fragmentShader: 'uniform sampler2D tS; uniform float uAmt; varying vec2 vUv;\nvoid main(){ gl_FragColor = vec4(texture2D(tS,vUv).rgb*uAmt, 1.0); }',
    blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false
  });
  if (!WANT_POST) return;
  const w = renderer.domElement.width, h = renderer.domElement.height;
  const O = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false };
  POST.scene = new THREE.WebGLRenderTarget(w, h, Object.assign({}, O, { depthBuffer: true, samples: LOW ? 0 : 2 }));
  let lw = Math.max(2, w >> 1), lh = Math.max(2, h >> 1);
  const N = 4;
  for (let i = 0; i < N; i++) {
    POST.levels.push({ a: new THREE.WebGLRenderTarget(lw, lh, O), b: new THREE.WebGLRenderTarget(lw, lh, O), w: lw, h: lh });
    lw = Math.max(2, lw >> 1); lh = Math.max(2, lh >> 1);
  }
  POST.bright = new THREE.ShaderMaterial({
    uniforms: { tS: { value: null }, uThr: { value: .86 }, uKnee: { value: .50 } },
    vertexShader: QUAD_VS,
    fragmentShader:
      'uniform sampler2D tS; uniform float uThr; uniform float uKnee; varying vec2 vUv;\n' +
      'void main(){ vec3 c = texture2D(tS, vUv).rgb;\n' +
      ' float l = dot(c, vec3(0.2126,0.7152,0.0722));\n' +
      ' float k = smoothstep(uThr, uThr+uKnee, l);\n' +
      ' gl_FragColor = vec4(c*k, 1.0); }'
  });
  POST.blur = new THREE.ShaderMaterial({
    uniforms: { tS: { value: null }, uDir: { value: new THREE.Vector2(1, 0) } },
    vertexShader: QUAD_VS,
    fragmentShader:
      'uniform sampler2D tS; uniform vec2 uDir; varying vec2 vUv;\n' +
      'void main(){ vec3 c = texture2D(tS, vUv).rgb * 0.2270270270;\n' +
      ' c += texture2D(tS, vUv + uDir*1.3846153846).rgb * 0.3162162162;\n' +
      ' c += texture2D(tS, vUv - uDir*1.3846153846).rgb * 0.3162162162;\n' +
      ' c += texture2D(tS, vUv + uDir*3.2307692308).rgb * 0.0702702703;\n' +
      ' c += texture2D(tS, vUv - uDir*3.2307692308).rgb * 0.0702702703;\n' +
      ' gl_FragColor = vec4(c, 1.0); }'
  });
  POST.comp = new THREE.ShaderMaterial({
    uniforms: {
      tS: { value: null }, tB: { value: null }, uRes: { value: new THREE.Vector2(w, h) },
      uT: { value: 0 }, uBloom: { value: .34 }, uCA: { value: .45 }, uGrain: { value: .006 },
      uVig: { value: .88 }, uExp: { value: .84 }, uFade: { value: 1 }, uSat: { value: 1.05 }
    },
    vertexShader: QUAD_VS,
    fragmentShader:
      'uniform sampler2D tS; uniform sampler2D tB; uniform vec2 uRes;\n' +
      'uniform float uT, uBloom, uCA, uGrain, uVig, uExp, uFade, uSat;\n' +
      'varying vec2 vUv;\n' +
      'vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }\n' +
      'void main(){\n' +
      ' vec2 d = vUv - 0.5; float r2 = dot(d,d);\n' +
      ' float ca = uCA * (0.30 + r2*2.6) * 0.0013;\n' +
      ' vec3 c;\n' +
      ' c.r = texture2D(tS, vUv + d*ca).r;\n' +
      ' c.g = texture2D(tS, vUv).g;\n' +
      ' c.b = texture2D(tS, vUv - d*ca).b;\n' +
      ' c += texture2D(tB, vUv).rgb * uBloom;\n' +
      ' c *= uExp;\n' +
      ' c = aces(c);\n' +
      ' float l = dot(c, vec3(0.2126,0.7152,0.0722));\n' +
      ' c = mix(vec3(l), c, uSat);\n' +
      ' c = mix(c, c*vec3(0.74,1.03,1.11), smoothstep(0.55,0.0,l)*0.80);\n' +    /* teal shadows */
      ' c = mix(c, c*vec3(1.035,0.995,0.968), smoothstep(0.50,1.0,l)*0.26);\n' + /* warm highs   */
      ' float v = smoothstep(1.22, 0.26, length(d*vec2(1.0,0.94))*1.42);\n' +
      ' c *= mix(1.0, v, uVig);\n' +
      ' float g = fract(sin(dot(vUv*uRes + uT*137.0, vec2(12.9898,78.233)))*43758.5453);\n' +
      ' c += (g-0.5)*uGrain;\n' +
      ' c *= uFade;\n' +
      ' vec3 e = pow(max(c,0.0), vec3(1.0/2.2));\n' +
      /* A touch of contrast, applied after the encode rather than before it:
         in linear the same curve mostly crushes the shadows, and this frame is
         nearly all shadow. Pivoted low, at 0.30, so it deepens the night
         without dimming the building sign. */
      ' e = clamp((e - 0.30) * 1.00 + 0.30, 0.0, 1.0);\n' +
      ' gl_FragColor = vec4( e, 1.0 );\n' +
      '}'
  });
}
function pass(mat, target, additive) {
  POST.quad.material = mat;
  renderer.setRenderTarget(target || null);
  if (!additive) renderer.clear(true, false, false);
  renderer.render(POST.qScene, POST.cam);
}
function renderPost() {
  const L = POST.levels;
  POST.bright.uniforms.tS.value = POST.scene.texture;
  pass(POST.bright, L[0].a);
  for (let i = 0; i < L.length; i++) {
    if (i > 0) { POST.up.blending = THREE.NoBlending; POST.up.uniforms.uAmt.value = 1; POST.up.uniforms.tS.value = L[i - 1].a; pass(POST.up, L[i].a); }
    POST.blur.uniforms.tS.value = L[i].a; POST.blur.uniforms.uDir.value.set(1 / L[i].w, 0); pass(POST.blur, L[i].b);
    POST.blur.uniforms.tS.value = L[i].b; POST.blur.uniforms.uDir.value.set(0, 1 / L[i].h); pass(POST.blur, L[i].a);
  }
  POST.up.blending = THREE.AdditiveBlending; POST.up.uniforms.uAmt.value = .52;
  for (let i = L.length - 1; i > 0; i--) { POST.up.uniforms.tS.value = L[i].a; pass(POST.up, L[i - 1].a, true); }
  POST.comp.uniforms.tS.value = POST.scene.texture;
  POST.comp.uniforms.tB.value = L[0].a;
  pass(POST.comp, null);
}

/* ================================================= 8 · the camera rig */
const FLOOR_NAMES = ['GROUND / RECEPTION', '01 / DineTap', '02 / ClinicTap', '03 / WEB DESIGN STUDIO', '04 / ROOFTOP / PRICING', 'BUILDING DIRECTORY', 'EXIT / FRONT DESK'];
const FLOOR_HEIGHT = 6.4;
const SHAFT_X = -9.7;
const SHAFT_Z = -25.2;
const CAM = [
  { p: [29, 18, 55], t: [0, 22, -31], fov: 39 },
  ...FLOOR_NAMES.map((_, index) => {
    const y = index * FLOOR_HEIGHT;
    return { p: [-5.45, y + 2.45, -25.6], t: [4.2, y + 2.18, -36.4], fov: 62 };
  })
];
const RIG = { prog: 0, smooth: 0, mx: 0, my: 0, tmx: 0, tmy: 0, intro: 0, focus: -1, focusAmt: 0 };
let tmpCam, entrancePath, entranceLook;
const _p = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3();
const floorPoint = new THREE.Vector3();
function buildRig() {
  const path = points => new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
  entrancePath = path([CAM[0].p,[10,11,15],[-6,4.3,-9],[SHAFT_X,2.55,-18],[SHAFT_X,2.45,SHAFT_Z],CAM[1].p]);
  entranceLook = path([CAM[0].t,[-2,13,-29],[-8,4.9,-28],[-8,2.6,-32],[-3.4,2.3,-36],CAM[1].t]);
  tmpCam = new THREE.PerspectiveCamera(CAM[0].fov, vpW() / vpH(), .2, 220);
  camera.layers.enable(2);
}
function applyCamera() {
  const progress = clamp(RIG.smooth, 0, CAM.length - 1);
  const mobile = clamp((1.55 - vpW() / vpH()) / 1.05, 0, 1);
  let fov;
  if (progress <= 1) {
    const approach = smooth(0, 1, progress);
    entrancePath.getPoint(approach, _p);
    entranceLook.getPoint(approach, _t);
    fov = lerp(CAM[0].fov + mobile * 9, CAM[1].fov + mobile * 8, smooth(.52, .98, progress));
    _d.subVectors(_p, _t).normalize();
    _p.addScaledVector(_d, mobile * 8 * (1 - smooth(.08, .56, progress)));
    _p.z += (1 - RIG.intro) * 3.8 * (1 - approach);
  } else {
    const floor = Math.min(Math.floor(progress), CAM.length - 2);
    const part = progress - floor;
    const from = CAM[floor], to = CAM[floor + 1];
    /* Each gap is a short building passage: step into the shaft, rise, then
       settle into the next room. Keeping the three beats separate makes the
       tour read as one continuous walk instead of a vertical camera lerp. */
    const shaftEntry = smooth(.03, .28, part);
    const rise = smooth(.22, .76, part);
    const arrive = smooth(.72, .98, part);
    _p.set(lerp(from.p[0], SHAFT_X, shaftEntry), lerp(from.p[1], to.p[1], rise),
      lerp(from.p[2], SHAFT_Z, shaftEntry));
    _p.lerp(floorPoint.set(...to.p), arrive);
    _t.set(lerp(from.t[0], to.t[0], rise), lerp(from.t[1], to.t[1], rise), lerp(from.t[2], to.t[2], rise));
    _t.x = lerp(_t.x, -4.8, smooth(.04,.30,part) * (1 - arrive));
    _t.y += (1 - arrive) * .28;
    /* A small eased passage turn makes each floor change read as a walk, not
       a static elevator cut, while the existing CAM endpoints stay intact. */
    const passage = Math.sin(sat(part) * Math.PI);
    const turn = floor % 2 ? -1 : 1;
    _p.x += turn * passage * .82;
    _p.z += passage * 2.1;
    _t.x += turn * passage * .36;
    fov = lerp(from.fov, to.fov, rise) + mobile * 8;
  }
  const interior = smooth(.53, .94, progress);
  const drift = lerp(.86, .19, interior);
  _p.x += (Math.sin(clock * .25) + RIG.mx * .65) * drift;
  _p.y += (Math.sin(clock * .19) + RIG.my * .45) * drift * .50;
  _p.z += Math.sin(clock * .17 + progress*.7) * drift * .26;
  _t.x -= RIG.mx * drift * .27;
  camera.position.copy(_p);
  camera.lookAt(_t);
  if (Math.abs(camera.fov - fov) > 1e-4) { camera.fov = fov; camera.updateProjectionMatrix(); }
}

/* Hold each interior while its copy is being read, then travel on natural scroll. */
const SECS = Array.from(document.querySelectorAll('.page section[data-cam]'));
const ROOM_TITLES = SECS.map(section => section.querySelector('h1,h2,h3'));
let roomTitleAnimation = null, activeRoom = -1;
let anchors = [], maxScroll = 1, activeSec = 0;
function revealRoomTitle(index) {
  if (REDUCE || !ROOM_TITLES[index] || typeof ROOM_TITLES[index].animate !== 'function') return;
  roomTitleAnimation?.cancel();
  roomTitleAnimation = ROOM_TITLES[index].animate([
    {opacity:.65, transform:'translateY(6px)'},
    {opacity:1, transform:'translateY(0)'}
  ], {duration:220, easing:'ease-out', fill:'both'});
}
function measure() {
  maxScroll = Math.max(1, document.documentElement.scrollHeight - vpH());
  const navHeight = document.querySelector('#nav').offsetHeight;
  anchors = SECS.map((el, index) => index === 0 ? 0 : clamp(el.offsetTop - navHeight - 8, 0, maxScroll));
}
function progressFor(y) {
  for (let i = 0; i < anchors.length - 1; i++) {
    if (y <= anchors[i + 1]) {
      const gap = anchors[i + 1] - anchors[i];
      const travel = i === 0 ? gap : Math.min(gap * .7, vpH() * .70);
      return i + clamp((y - anchors[i + 1] + travel) / Math.max(1, travel), 0, 1);
    }
  }
  return anchors.length - 1;
}

/* ============================================ 10 · the wordmark layout */
function layoutWord() {
  if (!WORD.group) return;
  const opening = CAM[0];
  const mobile = clamp((1.55 - vpW() / vpH()) / 1.05, 0, 1);
  tmpCam.fov = opening.fov + mobile * 9;
  tmpCam.aspect = vpW() / vpH();
  tmpCam.position.set(...opening.p);
  const target = new THREE.Vector3(...opening.t);
  tmpCam.position.addScaledVector(new THREE.Vector3().subVectors(tmpCam.position,target).normalize(),mobile * 8);
  tmpCam.lookAt(target);
  tmpCam.updateProjectionMatrix();
  tmpCam.updateMatrixWorld(true);
  // Set the lettering once in world space; the approach camera moves past it.
  const distance = 50;
  const height = Math.tan(THREE.MathUtils.degToRad(tmpCam.fov/2)) * distance;
  const width = height * tmpCam.aspect;
  const scale = width * 2 * (mobile > .25 ? .74 : .69) / WORD.ink.w;
  const baseline = new THREE.Vector3(-WORD.ink.cx*scale,-height*(mobile > .25 ? .63 : .66),-distance);
  baseline.x -= width * mobile * .035;
  WORD.group.scale.setScalar(scale);
  WORD.group.quaternion.copy(tmpCam.quaternion);
  WORD.group.position.copy(tmpCam.localToWorld(baseline));
}

/* =================================================== 11 · page wiring */
const $  = s => document.querySelector(s);
const $$ = s => [].slice.call(document.querySelectorAll(s));
const nav = $('#nav'), preEl = $('#pre'), preFill = $('#pre-fill');
const floorIndicator = $('#floor-indicator');
const FLOOR_LABELS = ['00 / ENTRANCE','01 / LOBBY','02 / DINETAP','03 / CLINICTAP','04 / WORK','05 / ROOFTOP','06 / DIRECTORY','07 / FRONT DESK','08 / EXIT'];
let activeFloorIndicator = -1;
function syncFloorIndicator(index) {
  if (!floorIndicator) return;
  const label = FLOOR_LABELS[clamp(index,0,FLOOR_LABELS.length - 1)] || FLOOR_LABELS[0];
  const text = floorIndicator.querySelector('span');
  if (!text || text.textContent === label) return;
  activeFloorIndicator = index;
  floorIndicator.classList.add('is-changing');
  if (typeof text.animate === 'function' && !REDUCE) {
    const animation = text.animate([{opacity:.35,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}], {duration:260,easing:'ease-out',fill:'both'});
    animation.finished.catch(() => {});
  }
  text.textContent = label;
  requestAnimationFrame(() => floorIndicator.classList.remove('is-changing'));
}

function wireReveals() {
  splitHeadingWords();
  const groups = new Map();
  const items = $$('[data-rv], .mask-line');
  items.forEach(el => {
    const key = el.parentElement;
    const arr = groups.get(key) || []; arr.push(el); groups.set(key, arr);
  });
  groups.forEach(arr => arr.forEach((el, i) => el.dataset.rvd = i * 85));
  const io = new IntersectionObserver(es => {
    es.forEach(e => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      const d = parseFloat(e.target.dataset.rvd || 0);
      setTimeout(() => e.target.classList.add('rv-in'), REDUCE ? 0 : d);
    });
  }, { rootMargin: '0px 0px -10% 0px', threshold: .04 });
  items.forEach(el => { if (!el.closest('#hero')) io.observe(el); });
}

function wireFaq() {
  const rows = $$('.story-faq details');
  if (!rows.length) return;
  document.documentElement.classList.add('faq-enhanced');
  const animations = new WeakMap();
  const setOpen = (row, open) => {
    const body = row.querySelector(':scope > p');
    if (!body) { row.open = open; return; }
    animations.get(row)?.cancel();
    if (!open) {
      row.open = true;
      const height = body.scrollHeight;
      if (REDUCE) { body.style.maxHeight = '0px'; body.style.opacity = '0'; row.open = false; return; }
      const animation = body.animate([{maxHeight:height+'px',opacity:1},{maxHeight:'0px',opacity:0}], {duration:260,easing:'ease-out',fill:'forwards'});
      animations.set(row, animation);
      animation.finished.then(() => { if (animations.get(row) === animation) { row.open = false; body.style.maxHeight = ''; body.style.opacity = ''; animations.delete(row); } }).catch(() => {});
      return;
    }
    rows.forEach(other => { if (other !== row && other.open) setOpen(other, false); });
    row.open = true;
    body.style.maxHeight = '0px'; body.style.opacity = '0';
    const height = body.scrollHeight;
    if (REDUCE) { body.style.maxHeight = ''; body.style.opacity = ''; return; }
    const animation = body.animate([{maxHeight:'0px',opacity:0},{maxHeight:height+'px',opacity:1}], {duration:300,easing:'ease-out',fill:'forwards'});
    animations.set(row, animation);
    animation.finished.then(() => { if (animations.get(row) === animation) { body.style.maxHeight = ''; body.style.opacity = ''; animations.delete(row); } }).catch(() => {});
  };
  rows.forEach(row => row.querySelector('summary')?.addEventListener('click', event => {
    event.preventDefault();
    setOpen(row, !row.open);
  }));
}

/* Word-level masks let every display heading arrive at a human reading pace.
   The original text remains the accessible label, while the visual words are
   explicitly presentational. The existing section observer still controls
   when each heading starts. */
function splitHeadingWords() {
  if (REDUCE) return;
  $$('h1.display, h2.display').forEach(heading => {
    const lines = heading.querySelectorAll('.mask-line');
    const targets = lines.length ? [].slice.call(lines) : [heading];
    targets.forEach(target => {
      if (target.dataset.wordReady === 'true') return;
      const phrase = target.textContent.replace(/\s+/g, ' ').trim();
      if (!phrase) return;
      target.dataset.wordReady = 'true';
      target.classList.add('word-reveal');
      target.setAttribute('aria-label', phrase);
      target.textContent = '';
      phrase.split(' ').forEach((word, i) => {
        if (i) target.appendChild(document.createTextNode(' '));
        const mask = document.createElement('span');
        const inner = document.createElement('span');
        mask.className = 'word-mask'; mask.setAttribute('aria-hidden', 'true');
        inner.className = 'word'; inner.textContent = word;
        inner.style.setProperty('--word-delay', (i * 72) + 'ms');
        mask.appendChild(inner); target.appendChild(mask);
      });
    });
  });
}

let heroSplit = null;
function loadHeroHeadlineSplit() {
  const headline = $('#hero-tagline');
  if (REDUCE || !headline || !headline.textContent.trim()) return;
  const phrase = headline.textContent.replace(/\s+/g, ' ').trim();
  headline.setAttribute('aria-label', phrase);
  const script = document.createElement('script');
  script.src = 'https://cdn.jsdelivr.net/npm/split-type@0.3.4/umd/index.min.js';
  script.async = true;
  const keepHeadlineVisible = () => { headline.style.opacity = '1'; };
  script.onload = () => {
    if (REDUCE || !window.SplitType) { keepHeadlineVisible(); return; }
    try {
      heroSplit = new window.SplitType(headline, {types:'words'});
      headline.setAttribute('aria-label', phrase);
      headline.querySelectorAll('.word').forEach((word, index) => {
        word.animate([
          {opacity:.4, transform:'translateY(8px)'},
          {opacity:1, transform:'translateY(0)'}
        ], {duration:300, delay:index * 35, easing:'ease-out', fill:'both'});
      });
    } catch { keepHeadlineVisible(); }
  };
  script.onerror = keepHeadlineVisible;
  document.head.appendChild(script);
  const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');
  reduceQuery.addEventListener('change', event => {
    if (!event.matches || !heroSplit) return;
    heroSplit.revert(); heroSplit = null; keepHeadlineVisible();
  }, {once:true});
}

/* Foreground PNGs are section-owned until their chapter is called. At that
   point the active stage becomes a fixed lower viewport plane; its predecessor
   remains there just long enough to blur and fade out before returning home.

   While it holds that plane the stage is re-parented into #fg-sky, which lives
   outside .page and so is not capped by its stacking context — that is the
   only way a cut-out can pass in front of the nav and the chapter rail. The
   move costs nothing in layout: the stage is position:fixed either way, and
   its placement rules key off [data-fg], not off the section it came from. */
function wireForegroundStages() {
  const pairs = $$('.sec .fg, .foot .fg').map(stage => ({
    section:stage.closest('.sec, .foot'), stage
  })).filter(pair => pair.section);
  if (!pairs.length) return;

  const sky = $('#fg-sky');
  const ratios = new Map(pairs.map(pair => [pair.section, 0]));
  const homes = new WeakMap(pairs.map(pair => [pair.stage, pair.section]));
  const timers = new WeakMap();
  let activeStage = null;

  const lift = stage => {
    if (!sky || stage.parentNode === sky) return;
    sky.appendChild(stage);
    /* A re-inserted element has no previous computed style, so the entrance
       would land already finished. Resolve the parked state in its new parent
       first and the pieces have something to rise from. */
    void stage.offsetWidth;
  };
  const park = stage => {
    const home = homes.get(stage);
    if (home && stage.parentNode !== home) home.insertBefore(stage, home.firstChild);
  };

  const retire = stage => {
    if (!stage || stage === activeStage) return;
    const pending = timers.get(stage);
    if (pending) clearTimeout(pending);
    stage.classList.remove('fg-active');
    if (REDUCE) { park(stage); return; }
    stage.classList.add('fg-retiring');
    timers.set(stage, setTimeout(() => {
      stage.classList.remove('fg-retiring');
      timers.delete(stage);
      park(stage);
    }, 820));
  };

  const activate = stage => {
    if (!stage || stage === activeStage) return;
    const pending = timers.get(stage);
    if (pending) clearTimeout(pending);
    stage.classList.remove('fg-retiring');
    lift(stage);
    stage.classList.add('fg-active');
    const prior = activeStage;
    activeStage = stage;
    retire(prior);
  };

  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => ratios.set(entry.target, entry.isIntersecting ? entry.intersectionRatio : 0));
    const next = pairs.reduce((best, pair) =>
      (ratios.get(pair.section) || 0) > (ratios.get(best.section) || 0) ? pair : best
    );
    const nextRatio = ratios.get(next.section) || 0;
    if (nextRatio > 0) activate(next.stage);
    else if (activeStage) {
      const prior = activeStage;
      activeStage = null;
      retire(prior);
    }
  }, { rootMargin:'-12% 0px -12% 0px', threshold:[0, .12, .32, .55] });

  pairs.forEach(pair => observer.observe(pair.section));
}

/* ------------------------------------------------------ leaving the hero
   Everything along the foot of the hero is spent the moment the walk starts:
   the cue has been read, the four chapters have been offered, the preview has
   been seen, and the scrim under them is only there to hold the type off the
   sanctuary. Letting the block slide away together reads as the page moving;
   giving each piece its own window empties the foot one element at a time
   instead, which reads as the hero standing down.

   The preview window is not staggered with the rest. It is the largest,
   flattest thing in the frame and a slow fade just dims it in place, so it
   goes early, goes quickly, and dissolves rather than fades: the blur is what
   makes the frame look like it is letting go of it rather than turning it
   down.

   Nothing is written until the scroll actually exits zero, and everything is
   handed back the moment it returns: these elements carry the page's own
   entrance reveal, and an inline opacity set at rest would pre-empt it. */
function wireHeroExit() {
  const hero = $('#hero'); if (!hero) return;
  /* at = where in the exit it starts, span = how long it takes to go */
  const seq = [
    { el: $('.peek'),      at: .00, span: .26, blur: 10 },
    { el: $('.hero-cue'),  at: .10, span: .30, shift: true },
    ...$$('.chip').map((el, i) => ({ el: el, at: .20 + i * .10, span: .30, shift: true })),
    { el: $('.chapters'),  at: .60, span: .30 },  /* shifting it carries the chips twice */
    { el: $('.hero-side'), at: .70, span: .30 }   /* its transform is the centring -50% */
  ].filter(o => o.el);
  let on = false, pending = 0;
  const apply = () => {
    const t = clamp(scrollY / Math.max(1, vpH() * .58), 0, 1);
    if (t <= 0) {
      if (!on) return;
      seq.forEach(o => {
        o.el.style.opacity = ''; o.el.style.transform = ''; o.el.style.filter = '';
        o.el.style.pointerEvents = ''; o.el.style.transition = '';
      });
      on = false; return;
    }
    on = true;
    seq.forEach(o => {
      /* these carry the reveal's own .9s opacity transition, which would
         animate every value written here — the fade would then trail the
         scroll by most of a second and stop reading as scroll-driven */
      o.el.style.transition = 'none';
      const a = 1 - smooth(o.at, o.at + o.span, t);
      o.el.style.opacity = a.toFixed(3);
      if (o.shift) o.el.style.transform = 'translate3d(0,' + ((1 - a) * 15).toFixed(1) + 'px,0)';
      if (o.blur) o.el.style.filter = a > .999 ? '' : 'blur(' + ((1 - a) * o.blur).toFixed(1) + 'px)';
      o.el.style.pointerEvents = a < .05 ? 'none' : '';
    });
  };
  const schedule = () => {
    if (pending) return;
    pending = requestAnimationFrame(() => { pending = 0; apply(); });
  };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule, { passive: true });
  apply();
}

function wireNav() {
  const links = Array.from($$('.nav-link'));
  const linkSections = links.map(link => SECS.indexOf(document.querySelector(link.getAttribute('href'))));
  let pending = 0;
  const sync = () => {
    const index = Math.round(progressFor(scrollY));
    if (index === activeSec) return;
    activeSec = index;
    links.forEach((link, i) => {
      if (linkSections[i] === index) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  };
  const schedule = () => {
    if (pending) return;
    pending = requestAnimationFrame(() => { pending = 0; sync(); });
  };
  addEventListener('scroll', schedule, { passive: true });
}

function wireFocus() {
  const set = i => { RIG.focus = i; };
  $$('[data-chip]').forEach(el => {
    el.addEventListener('mouseenter', () => { set(+el.dataset.chip); $$('[data-chip]').forEach(o => o.classList.toggle('on', o === el)); });
    el.addEventListener('mouseleave', () => { set(-1); el.classList.remove('on'); });
  });
  $$('[data-les]').forEach(el => {
    el.addEventListener('mouseenter', () => set(+el.dataset.les % 4));
    el.addEventListener('mouseleave', () => set(-1));
  });
}

function wireCursor() {
  const dot = $('#cursor-dot'), ring = $('#cursor-ring');
  const finePointer = matchMedia('(pointer: fine)').matches;
  const hoverAvailable = matchMedia('(hover: hover)').matches;
  if (!finePointer || !hoverAvailable || REDUCE || !dot || !ring) return;
  let x = vpW() / 2, y = vpH() / 2, tx2 = x, ty = y;
  let cursorFrame = 0;
  const deactivate = () => {
    document.documentElement.classList.remove('cursor-active','cursor-hover');
    cursorFrame && cancelAnimationFrame(cursorFrame);
    cursorFrame = 0;
  };
  const activate = e => {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') { deactivate(); return false; }
    document.documentElement.classList.add('cursor-active');
    dot.classList.add('cursor-engaged');
    tx2 = e.clientX; ty = e.clientY;
    dot.style.transform = 'translate3d(' + tx2.toFixed(1) + 'px,' + ty.toFixed(1) + 'px,0)';
    RIG.tmx = (e.clientX / vpW()) * 2 - 1;
    RIG.tmy = -((e.clientY / vpH()) * 2 - 1);
    return true;
  };
  function tick() {
    cursorFrame = 0;
    if (document.hidden || !document.documentElement.classList.contains('cursor-active')) return;
    x += (tx2 - x) * .18; y += (ty - y) * .18;
    ring.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
    if (Math.abs(x - tx2) + Math.abs(y - ty) > .4) cursorFrame = requestAnimationFrame(tick);
  }
  addEventListener('pointermove', e => { if (activate(e) && !cursorFrame) cursorFrame = requestAnimationFrame(tick); }, { passive: true });
  document.addEventListener('pointerover', e => {
    const target = e.target.closest?.('a,button,summary,select');
    if (target && target !== e.relatedTarget?.closest?.('a,button,summary,select')) document.documentElement.classList.add('cursor-hover');
  }, { passive: true });
  document.addEventListener('pointerout', e => {
    if (!e.relatedTarget || !e.relatedTarget.closest?.('a,button,summary,select')) document.documentElement.classList.remove('cursor-hover');
    if (!e.relatedTarget) deactivate();
  }, { passive: true });
  document.addEventListener('focusin', e => { if (e.target.matches?.('a,button,summary,select')) document.documentElement.classList.add('cursor-hover'); });
  document.addEventListener('focusout', e => { if (e.target.matches?.('a,button,summary,select')) document.documentElement.classList.remove('cursor-hover'); });
  addEventListener('pointerleave', deactivate, { passive: true });
  addEventListener('pagehide', deactivate);
}

function wireTouchFeedback() {
  if (REDUCE || !matchMedia('(pointer: coarse)').matches) return;
  $$('.primary-cta').forEach(el => el.addEventListener('pointerdown', event => {
    const r = el.getBoundingClientRect();
    const ripple = document.createElement('i');
    ripple.className = 'tap-ripple';
    ripple.style.left = (event.clientX - r.left) + 'px';
    ripple.style.top = (event.clientY - r.top) + 'px';
    ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
    el.append(ripple);
  }, { passive: true }));
}

function wireSpotlights() {
  if (REDUCE || !matchMedia('(hover:hover) and (pointer:fine)').matches) return;
  $$('.portfolio-item,.pricing-scene>div').forEach(card => {
    const inner = card.matches('.portfolio-item') ? card.querySelector(':scope > .press-inner') : null;
    card.addEventListener('pointermove', event => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--spot-x', ((event.clientX - r.left) / r.width * 100).toFixed(1) + '%');
      card.style.setProperty('--spot-y', ((event.clientY - r.top) / r.height * 100).toFixed(1) + '%');
      if (inner) {
        inner.style.setProperty('--tilt-x', clamp((event.clientX - (r.left + r.width / 2)) / r.width * 8, -4, 4).toFixed(2) + 'deg');
        inner.style.setProperty('--tilt-y', clamp((r.top + r.height / 2 - event.clientY) / r.height * 8, -4, 4).toFixed(2) + 'deg');
      }
    }, { passive: true });
    card.addEventListener('pointerleave', () => {
      inner?.style.removeProperty('--tilt-x');
      inner?.style.removeProperty('--tilt-y');
    }, { passive: true });
  });
}

function makeGrain() {
  const S = 180, c = cvs(S, S), x = c.getContext('2d');
  const im = x.createImageData(S, S), d = im.data, r = mulberry32(9);
  for (let i = 0; i < S * S; i++) {
    const v = 110 + r() * 90;
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  $('#grain').style.backgroundImage = 'url(' + c.toDataURL('image/png') + ')';
}

/* ============================================ 12 · the card viewports */
const CARDS = [];
function buildCards() {
  const defs = [
    { p: [27, 18, 53], t: [0, 23, -31], fov: 40 },
    { p: [-5, 8.77, -26.8], t: [2.4, 8.48, -40], fov: 59 },
    { p: [-5.2, 2.4, -27], t: [2.2, 2.05, -39], fov: 59 },
    { p: [4.2, 2.8, -28], t: [1.8, 2.3, -39], fov: 59 }
  ];
  $$('[data-view]').forEach(el => {
    const d = defs[+el.dataset.view]; if (!d) return;
    const c = new THREE.PerspectiveCamera(d.fov, 4 / 5, .3, 200);
    c.position.set(d.p[0], d.p[1], d.p[2]);
    c.lookAt(d.t[0], d.t[1], d.t[2]);
    c.layers.set(0);
    c.userData = { home: c.position.clone(), look: new THREE.Vector3(d.t[0], d.t[1], d.t[2]), push: 0, want: 0 };
    CARDS.push({ cam: c, el: el.querySelector('[data-frame]') || el, rect: null });
    const control = el.querySelector('.showcase-preview');
    let previewTimer = 0;
    const preview = on => {
      c.userData.want = on ? 1 : 0;
      el.classList.toggle('previewing', on);
      control?.setAttribute('aria-pressed', String(on));
    };
    el.addEventListener('mouseenter', () => preview(true));
    el.addEventListener('mouseleave', () => preview(false));
    el.addEventListener('focusin', () => preview(true));
    el.addEventListener('focusout', event => { if (!el.contains(event.relatedTarget)) preview(false); });
    el.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'mouse' && !event.target.closest?.('.showcase-preview')) {
        preview(true);
        clearTimeout(previewTimer);
        previewTimer = setTimeout(() => preview(false), 900);
      }
    }, { passive: true });
    control?.addEventListener('click', event => {
      event.stopPropagation();
      preview(!c.userData.want);
      clearTimeout(previewTimer);
      if (c.userData.want) previewTimer = setTimeout(() => preview(false), 1400);
    });
  });
}
/* A render target keeps its own viewport/scissor — renderer.setScissor()
   only ever reaches the default framebuffer, so the region has to be set on
   whichever surface we are actually drawing into, and re-bound to take. */
const _push = new THREE.Vector3();
function setRegion(rt, x, y, w, h) {
  if (rt) {
    const pr = renderer.getPixelRatio();
    rt.viewport.set(x * pr, y * pr, w * pr, h * pr);
    rt.scissor.set(x * pr, y * pr, w * pr, h * pr);
    rt.scissorTest = true;
    renderer.setRenderTarget(rt);
  } else {
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    renderer.setScissorTest(true);
  }
}
function clearRegion(rt) {
  if (rt) {
    rt.viewport.set(0, 0, rt.width, rt.height);
    rt.scissor.set(0, 0, rt.width, rt.height);
    rt.scissorTest = false;
    renderer.setRenderTarget(rt);
  } else {
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, vpW(), vpH());
    renderer.setScissor(0, 0, vpW(), vpH());
  }
}
function cardBuffer(C, w, h) {
  const pr = Math.min(renderer.getPixelRatio(), 1.25);
  const W = Math.max(8, Math.round(w * pr)), H = Math.max(8, Math.round(h * pr));
  if (C.rt && C.rt.width === W && C.rt.height === H) return C.rt;
  if (C.rt) C.rt.dispose();
  C.rt = new THREE.WebGLRenderTarget(W, H, {
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: false
  });
  C.dirty = true;
  return C.rt;
}
function aimCard(C, aspect) {
  const c = C.cam, u = c.userData;
  c.aspect = aspect; c.updateProjectionMatrix();
  _push.subVectors(u.look, u.home).normalize();
  c.position.copy(u.home).addScaledVector(_push, u.push * .55);
  c.lookAt(u.look);
}
/* Each viewport keeps its own buffer and only re-renders when it is moving
   or when its slot in the refresh rota comes round — the views are static,
   so paying for four scene traversals every frame buys nothing. */
/* The blit lands in the composite at the element's screen rect, and the canvas
   knows nothing about the DOM stacked over it — so a card the page has faded
   goes on painting a live view into the frame with no card around it, which is
   what put a second lit scene in the corner once the hero exit started dimming
   the preview. Cull on the element's effective opacity, not just its rect.

   Below full opacity is the right place to stop: the card's own still is
   opaque, so the view behind it only ever shows through by (1 − alpha). At
   alpha just under one that is nothing, and the cut is invisible. */
function cardAlpha(el) {
  let a = 1;
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (s.display === 'none' || s.visibility === 'hidden') return 0;
    a *= +s.opacity;
    if (a < .001) return 0;
  }
  return a;
}
function renderCards(rt) {
  if (!CARDS.length) return;
  let drew = false;
  for (let i = 0; i < CARDS.length; i++) {
    const C = CARDS[i], r = C.el.getBoundingClientRect();
    if (r.bottom < -40 || r.top > vpH() + 40 || r.width < 4) continue;
    if (cardAlpha(C.el) < .995) continue;
    if (!C.el.hasAttribute('data-live-preview')) C.el.setAttribute('data-live-preview','');
    /* a card carrying cloth has no background left of its own, so the blit
       would show through the fabric's rounded corners and past its edges */
    if (C.el.classList.contains('on-cloth')) continue;
    if (!PERF.post) {                              /* direct path: straight in */
      setRegion(rt, r.left, vpH() - r.bottom, r.width, r.height);
      renderer.clear(true, true, false);
      aimCard(C, r.width / r.height);
      renderer.render(scene, C.cam);
      drew = true; continue;
    }
    const buf = cardBuffer(C, r.width, r.height);
    const u = C.cam.userData;
    if (C.dirty || Math.abs(u.push - u.want) > .002 || (FRAME + i * 7) % 24 === 0) {
      aimCard(C, r.width / r.height);
      renderer.setRenderTarget(buf);
      renderer.clear(true, true, false);
      renderer.render(scene, C.cam);
      C.dirty = false;
    }
    setRegion(rt, r.left, vpH() - r.bottom, r.width, r.height);
    POST.up.blending = THREE.NoBlending;
    POST.up.uniforms.uAmt.value = 1;
    POST.up.uniforms.tS.value = buf.texture;
    pass(POST.up, rt);
    drew = true;
  }
  if (drew) clearRegion(rt);
}

/* ==================================================== 13 · the machine */
let running = false, tPrev = 0, clock = 0, fadeIn = 0;
const INTRO = { t0: 0 };

let resizePending = false, lastResizeW = 0, lastResizeH = 0, lastResizeScale = 0;
function resize() {
  const w = vpW(), h = vpH();
  if (w === lastResizeW && h === lastResizeH && PERF.scale === lastResizeScale) return;
  lastResizeW = w; lastResizeH = h; lastResizeScale = PERF.scale;
  document.documentElement.style.setProperty('--vw', w + 'px');
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, DPR_CAP) * PERF.scale);
  renderer.setSize(w, h, true);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  const pw = renderer.domElement.width, ph = renderer.domElement.height;
  if (PERF.post && POST.scene) {
    POST.scene.setSize(pw, ph);
    POST.comp.uniforms.uRes.value.set(pw, ph);
    let lw = Math.max(2, pw >> 1), lh = Math.max(2, ph >> 1);
    POST.levels.forEach(L => { L.a.setSize(lw, lh); L.b.setSize(lw, lh); L.w = lw; L.h = lh; lw = Math.max(2, lw >> 1); lh = Math.max(2, lh >> 1); });
  }
  /* multisampling is the first thing to go when the budget tightens */
  if (POST.scene) {
    const want = (!LOW && PERF.scale > .78) ? 2 : 0;
    if (POST.scene.samples !== want) { POST.scene.samples = want; POST.scene.dispose(); }
  }
  CARDS.forEach(C => { C.dirty = true; });
  if (PERF.shadows && WORLD.key) WORLD.key.shadow.needsUpdate = true;
  if (WORLD.embers) WORLD.embers.material.uniforms.uSize.value = h * renderer.getPixelRatio() * .5;
  if (WISP.mesh) WISP.mesh.material.uniforms.uPx.value = h * renderer.getPixelRatio();
  layoutWord();
  measure();
}
function scheduleResize() { resizePending = true; }
function applyResize() { if (resizePending) { resizePending = false; resize(); } }

let activeReveal = 0;
function updateWorld(dt) {
  WORLD.uT.value = clock;
  updateAtriumDust();
  updateAtmosphereEffects();
  if (scene.fog && WORLD.fogBase) {
    const drift = REDUCE ? 0 : Math.sin(clock * .12) * 1.35;
    scene.fog.near = WORLD.fogBase.near + drift;
    scene.fog.far = WORLD.fogBase.far + drift * 2.4;
  }
  WORLD.windowLights?.forEach((light, index) => {
    const flicker = REDUCE ? 1 : 1 + .035 * Math.sin(clock * 1.7 + index * 1.9) + .014 * Math.sin(clock * 4.2 + index);
    light.intensity = light.userData.baseIntensity * flicker;
  });

  // One visitor leads the entire tour; floor changes happen at the same
  // shaft passage as the camera, so there is never a duplicate figure.
  if (WORLD.walker) {
    const figure = WORLD.walker;
    const tour = clamp(RIG.smooth, 0, SECS.length - 1);
    if (tour < 1) {
      const walk = smooth(.08, .72, tour);
      figure.position.set(lerp(-5.2, SHAFT_X, walk), 0, 8 - 29 * walk);
      figure.scale.setScalar(1 - .53 * walk);
      const stride = Math.sin(walk * Math.PI * 8) * .28 * (1 - walk);
      figure.userData.legs[0].rotation.x = stride;
      figure.userData.legs[1].rotation.x = -stride;
    } else {
      const interior = tour - 1;
      const floorIndex = Math.min(FLOOR_NAMES.length - 1, Math.floor(interior));
      const route = smooth(0, .82, interior - floorIndex);
      figure.position.set(lerp(-3.1, 2.0, route), floorIndex * FLOOR_HEIGHT, lerp(-29.3, -38, route));
      figure.scale.setScalar(lerp(.86, .68, route));
      const stride = Math.sin((interior - floorIndex) * Math.PI * 12) * .26 * (1 - smooth(.72, .9, route));
      figure.userData.legs[0].rotation.x = stride;
      figure.userData.legs[1].rotation.x = -stride;
    }
    figure.visible = true;
  }

  const floorPosition = RIG.smooth - 1;
  WORLD.floorLights.forEach((materials, index) => {
    const proximity = 1 - smooth(.15, 1.03, Math.abs(floorPosition - index));
    const wake = Math.max(.13, proximity);
    const flicker = 1 + .034 * Math.sin(clock * 2.25 + index * 1.27) + .016 * Math.sin(clock * 5.7 + index);
    materials.forEach(material => { material.emissiveIntensity = (.28 + wake * 1.38) * (REDUCE ? 1 : flicker); });
    if (WORLD.roomLights?.[index]) WORLD.roomLights[index].intensity = (REDUCE ? 1 : flicker) * (.66 + wake * 1.12);
    const motion = WORLD.floorMotion[index];
    motion.panel.material.opacity = motion.solid ? 1 : .78 + proximity * (.20 + .02*Math.sin(clock*2.4+index));
    motion.tablet.position.y = motion.tabletY + proximity*(.015+.014*Math.sin(clock*.81+index));
    motion.tablet.rotation.z = proximity*.09*Math.sin(clock*.64+index);
    const phase = Math.floor(clock*(LOW?.55:1.15));
    if (proximity>.45 && phase!==motion.phase) {
      motion.draw(phase);
      motion.phase = phase;
    }
  });
  WORLD.towerSign.material.opacity = REDUCE ? .98 : .90 + .09*Math.sin(clock*1.1) + .018*Math.sin(clock*6);
  WORLD.towerSign.scale.y = REDUCE ? 1 : 1 + .008 * Math.sin(clock * 1.1);
  const arrived = Math.min(SECS.length - 1, Math.floor(RIG.smooth + .12));
  if (arrived !== activeFloorIndicator) syncFloorIndicator(arrived);
  if (arrived !== activeRoom) { activeRoom = arrived; revealRoomTitle(arrived); }
  for (let i = activeReveal + 1; i <= arrived; i++) SECS[i].classList.add('floor-arrived');
  activeReveal = Math.max(activeReveal, arrived);

  /* haze slides across the courtyard */
  if (WORLD.haze) WORLD.haze.forEach(h => {
    h.position.x = h.userData.x0 + Math.sin(clock * h.userData.sp + h.userData.ph) * 5.5;
    h.quaternion.copy(camera.quaternion);
  });

  if (WORD.group) {
    const exit = smooth(.055,.48,RIG.smooth);
    WORD.glyphs.forEach((glyph,index) => {
      const enter = easeOut(clamp((WORD.reveal - index*.086)/.54,0,1));
      glyph.position.y = glyph.userData.baseY - (1-enter)*WORD.ink.asc*.40 + exit*(12+index*4);
      glyph.position.z = -exit*(55+index*11);
      glyph.rotation.y = (index-3) * exit * .034;
      glyph.material.opacity = enter*(1-exit);
      glyph.userData.depth.material.opacity = glyph.material.opacity*.75;
      glyph.visible = glyph.material.opacity>.004;
    });
  }
  updateWisps(dt);
  if (CARDS.length) CARDS.forEach(C => { const u = C.cam.userData; u.push = damp(u.push, u.want, 3.4, dt); });
}

let FRAME = 0;
function render() {
  FRAME++;
  renderer.setRenderTarget(PERF.post ? POST.scene : null);
  renderer.clear(true, true, false);
  renderer.render(scene, camera);
  renderCards(PERF.post ? POST.scene : null);
  renderer.setRenderTarget(null);
  if (PERF.post) {
    POST.comp.uniforms.uT.value = clock;
    POST.comp.uniforms.uFade.value = fadeIn;
    renderPost();
  }
}

function frame(now) {
  if (!running) return;
  applyResize();
  const raw = (now - tPrev) / 1000 || 0;
  const dt = Math.min(raw, .05);              /* animation never jumps … */
  tPrev = now; clock += dt;
  fadeIn = 1;

  if (!PERF.locked && clock > 2.2) {
    PERF.acc += raw; PERF.n++;      /* … but the governor reads the truth */
    if (PERF.n >= 40 || PERF.acc > .9) {
      const avg = PERF.acc / PERF.n; PERF.acc = 0; PERF.n = 0;
      if (avg > .0230 && PERF.scale > .55) {
        PERF.scale = Math.max(.55, PERF.scale * (avg > .05 ? .64 : .85));
        resizePending = true;
      } else if (avg > .0230 && PERF.post) {
        PERF.post = false;
      } else if (avg > .0230 && PERF.shadows) {
        PERF.shadows = false;
        renderer.shadowMap.enabled = false;
        if (WORLD.key) WORLD.key.castShadow = false;
        scene.traverse(o => { if (o.castShadow) o.castShadow = false; if (o.receiveShadow) o.receiveShadow = false; });
      } else if (avg > .0230 && !PERF.simplified) {
        PERF.simplified = true;
        WORLD.haze?.forEach(h => { h.visible = false; });
      } else if (avg < .0138 && PERF.scale < 1) {
        PERF.scale = Math.min(1, PERF.scale + .08);
        resizePending = true;
      }
    }
  }
  RIG.prog = progressFor(scrollY);
  RIG.smooth = REDUCE ? RIG.prog : damp(RIG.smooth, RIG.prog, 6.6, dt);
  RIG.mx = damp(RIG.mx, RIG.tmx, 2.6, dt);
  RIG.my = damp(RIG.my, RIG.tmy, 2.6, dt);
  if (INTRO.t0) {
    const el = (now - INTRO.t0) / 1000;
    RIG.intro = sat(el / 2.4);
    WORD.reveal = Math.min(1.2, .12 + el / 1.05);
  }

  window.__revoltzLenisRaf?.(now);
  applyCamera();
  updateWorld(dt);
  render();
  if (!revealed) {
    addAtriumDust();
    revealed = true;
    document.body.classList.add('scene-rendered', 'wordmark-live', 'wordmark-ready');
    document.dispatchEvent(new Event('revoltz-rendered'));
    preEl.classList.add('done');
    clearTimeout(watchdog);
    requestAnimationFrame(loadHeroHeadlineSplit);
  }
  queue();
}
let pendingFrame = 0, sceneOnscreen = true;
function queue() {
  if (running && !document.hidden) pendingFrame = requestAnimationFrame(now => {
    try { frame(now); }
    catch (err) { fallback(err); }
  });
}
function stopRendering() { running = false; cancelAnimationFrame(pendingFrame); pendingFrame = 0; }
function resumeRendering() { if (!failed && !running && !document.hidden && sceneOnscreen) { running = true; tPrev = performance.now(); queue(); } }

/* ======================================================== 14 · booting */
/* Scene engine and choreography: MIT License, Copyright (c) 2026 Meng To. See LICENSE. */
const cityMat = (color, roughness = .8, metalness = .08) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });
const CITY_M = {
  concrete: cityMat(0x21333a), asphalt: cityMat(0x0e181d), steel: cityMat(0x35515a, .34, .68),
  glass: new THREE.MeshBasicMaterial({ color: 0x1d3942, transparent: true, opacity: .36, depthWrite: false, side: THREE.DoubleSide }),
  lime: new THREE.MeshBasicMaterial({ color: hdr(1.20, 2.0, .55), toneMapped: false }),
  amber: new THREE.MeshBasicMaterial({ color: hdr(1.9, .82, .30), toneMapped: false }),
  cream: cityMat(0xc1bbae), wood: cityMat(0x73503a), blue: cityMat(0x2a4b50),
  screen: new THREE.MeshBasicMaterial({ color: hdr(.38, .90, .82), toneMapped: false })
};
function cityBox(parent, w, h, d, x, y, z, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); parent.add(m); return m;
}
function cityText(text, w, h, color, size = 92) {
  const c = cvs(1024, 256), x = c.getContext('2d');
  x.clearRect(0, 0, 1024, 256);
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 ' + size + 'px Onest, sans-serif';
  x.fillStyle = color; x.shadowColor = color; x.shadowBlur = 28;
  x.fillText(text, 512, 124, 970);
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tx(c), transparent: true, depthWrite: false, toneMapped: false }));
}
function buildCityLights() {
  /* A shallow distance falloff gives the lobby a real night-air depth while
     keeping the near copy and building edges crisp. It matches the scene's
     clear colour so the far wall dissolves into the same night. */
  scene.fog = new THREE.Fog(0x071018, LOW ? 19 : 26, LOW ? 168 : 210);
  scene.background = new THREE.Color(0x071018);
  scene.add(new THREE.HemisphereLight(0x9cc7ce, 0x24150e, .96));
  const key = new THREE.DirectionalLight(0xb0d4dc, 1.55);
  key.position.set(-14, 30, 18); key.target.position.set(0, 10, -30);
  scene.add(key.target); scene.add(key); WORLD.key = key;
  if (WANT_SHADOW) { key.castShadow = true; key.shadow.mapSize.set(LOW ? 512 : 1024, LOW ? 512 : 1024);
    Object.assign(key.shadow.camera, { left: -27, right: 27, top: 36, bottom: -12, near: 1, far: 95 }); }
  WORLD.windowLights = [];
  WORLD.fogBase = {near:LOW ? 19 : 26, far:LOW ? 168 : 210};
  [[0, 3, -19, 0xffad61, 3.8, 22], [0, 10, -19, 0xb8dcd0, 3.2, 21],
   [0, 17, -19, 0x86bad0, 3.45, 23], [0, 24, -25, 0xffb96e, 2.8, 23],
   [-10, 6, 3, 0xffb86e, 3.25, 28]].forEach(([x,y,z,c,intensity,range]) => {
    const l = new THREE.PointLight(c, intensity, range, 2); l.position.set(x,y,z); l.userData.baseIntensity = intensity; scene.add(l); WORLD.windowLights.push(l);
  });
}
function buildCityStreet() {
  const street = boxBatches(scene);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 220), CITY_M.asphalt);
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, -.12, -25); ground.receiveShadow = true; scene.add(ground);
  street.add(CITY_M.concrete, 56, .24, 7, 0, .02, -11);
  for (let i = -4; i <= 4; i++) street.add(CITY_M.cream, .13, .015, 1.8, i * 5.0, .02, 4);
  // Narrow shopfronts, sign bands and irregular balconies give the street a local scale.
  const rnd = mulberry32(98);
  for (const side of [-1, 1]) for (let i = 0; i < (LOW ? 2 : 5); i++) {
    const x = side * (20 + i * 10), z = -28 - (i % 2) * 10;
    const h = 10 + rnd() * 17;
    const facade = i%3 === 0 ? CITY_M.steel : (i%3 === 1 ? CITY_M.concrete : CITY_M.blue);
    street.add(facade, 8.5, h, 10, x, h/2, z);
    street.add(CITY_M.steel, 8.05, .16, 9.55, x, h + .08, z);
    for (let y = 2.5; y < h-1; y += 3.5) for (let dx of [-2.4, 0, 2.4]) {
      if (rnd() > .27) street.add(rnd()>.55 ? CITY_M.amber : CITY_M.screen,1.35,1.65,.045,x+dx,y,z+5.02);
    }
    street.add(CITY_M.steel, 8.7, .18, .55, x, 3.6, z+5.35);
  }
  // Repeated small blocks form a skyline; no bitmap or distant texture upload.
  const skyline = LOW ? 14 : 34;
  for (let i = 0; i < skyline; i++) {
    const x = (i - skyline / 2) * (LOW ? 12 : 6.2), h = 7 + rnd()*25;
    const z = -68-rnd()*12;
    street.add(i%3 === 0 ? CITY_M.blue : CITY_M.concrete, 5.2, h, 7, x, h/2, z);
    for (let y=3; y<h-2; y+=4) if (rnd()>.35)
      street.add(rnd()>.5 ? CITY_M.amber : CITY_M.screen,2.6,.8,.045,x,y,z+3.51);
  }
  street.finish();
}
function boxBatches(parent) {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const buckets = new Map();
  const position = new THREE.Vector3(), scale = new THREE.Vector3();
  const quaternion = new THREE.Quaternion(), matrix = new THREE.Matrix4();
  return {
    add(material, w, h, d, x, y, z) {
      if (!buckets.has(material)) buckets.set(material, []);
      buckets.get(material).push([w,h,d,x,y,z]);
    },
    finish() {
      buckets.forEach((boxes, material) => {
        const batch = new THREE.InstancedMesh(geometry, material, boxes.length);
        boxes.forEach(([w,h,d,x,y,z], index) => {
          matrix.compose(position.set(x,y,z), quaternion, scale.set(w,h,d));
          batch.setMatrixAt(index,matrix);
        });
        batch.instanceMatrix.needsUpdate = true;
        batch.frustumCulled = false; // Older Three.js bounds only describe the shared unit box.
        parent.add(batch);
      });
    }
  };
}

function buildFacadeEnvironment() {
  const texture = cvs(LOW ? 256 : 512, LOW ? 128 : 256);
  const ctx = texture.getContext('2d');
  const w = texture.width, h = texture.height;
  const sky = ctx.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,'#142638');
  sky.addColorStop(.34,'#315765');
  sky.addColorStop(.66,'#1d3c49');
  sky.addColorStop(1,'#081017');
  ctx.fillStyle = sky;
  ctx.fillRect(0,0,w,h);
  const rnd = mulberry32(174);
  for (let x=0; x<w; x+=8) {
    const roof = h * (.45 + rnd() * .16);
    ctx.fillStyle = '#192b35';
    ctx.fillRect(x,roof,6,h*.2);
    ctx.fillStyle = rnd() < .43 ? '#d1a074' : '#739e9b';
    for (let y=roof+4; y<roof+h*.13; y+=5) {
      if (rnd() < .62) ctx.fillRect(x+1,y,4,1);
    }
  }
  ctx.fillStyle = '#82aab7';
  ctx.fillRect(w*.18,h*.19,w*.22,h*.018);
  ctx.fillStyle = '#ba8d65';
  ctx.fillRect(w*.72,h*.66,w*.13,h*.024);
  const map = tx(texture);
  map.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromEquirectangular(map);
  map.dispose();
  pmrem.dispose();
  WORLD.facadeEnvironment = environment;
}

function roomPanel(name, floor, accent) {
  const S = 2, texture = cvs(512*S,256*S);
  const ctx = texture.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  const wash = ctx.createLinearGradient(0,0,512*S,256*S);
  wash.addColorStop(0,'#253b44');
  wash.addColorStop(1,'#101d25');
  const map = tx(texture);
  const draw = phase => {
    ctx.fillStyle = wash;
     ctx.fillRect(0,0,512*S,256*S);
     ctx.fillStyle = accent;
     ctx.textAlign = 'center';
     ctx.fillRect(28*S,35*S,65*S,3*S);
     ctx.font = '700 ' + (18*S) + 'px system-ui,sans-serif';
     ctx.fillText('REVOLTZ  /  ' + (floor === 0 ? 'GROUND' : floor <= 4 ? String(floor).padStart(2,'0') : 'EXIT'),256*S,68*S,456*S);
    ctx.fillStyle = '#f7fbef';
     ctx.font = floor === 4 ? '800 ' + (26*S) + 'px system-ui,sans-serif' : '700 ' + (36*S) + 'px system-ui,sans-serif';
     ctx.fillText(floor === 4 ? 'ROOFTOP / PRICING' : name,256*S,132*S,448*S);
     ctx.textAlign = 'left';
    ctx.fillStyle = accent;
     const bars = floor === 4 ? 10 : floor === 5 ? 0 : 16;
     const step = bars ? 456*S / bars : 0;
     if (floor === 5) {
       ctx.globalAlpha = .55;
       ctx.fillRect(28*S,214*S,456*S,2*S);
       ctx.globalAlpha = .9;
       ctx.fillRect(28*S,214*S,108*S,4*S);
     } else for (let i=0; i<bars; i++) {
       const height = 5 + Math.round((1+Math.sin(i*1.42+phase*.51))*6);
       ctx.globalAlpha = floor === 4 ? .78 : .34 + (i%4)*.11;
       ctx.fillRect(28*S+i*step,214*S-height*S,floor === 4 ? 22*S : 16*S,height*S);
    }
     if (floor === 4) { ctx.globalAlpha = .7; ctx.fillRect(28*S,216*S,456*S,1*S); }
     if (floor === 5) {
       const edge = ctx.createRadialGradient(256*S,128*S,48*S,256*S,128*S,310*S);
       edge.addColorStop(0,'rgba(0,0,0,.82)'); edge.addColorStop(.7,'rgba(0,0,0,.62)');
       edge.addColorStop(1,'rgba(0,0,0,0)');
       ctx.globalCompositeOperation = 'destination-in';
       ctx.fillStyle = edge; ctx.fillRect(0,0,512*S,256*S);
       ctx.globalCompositeOperation = 'source-over';
     }
    ctx.globalAlpha = 1;
    map.needsUpdate = true;
  };
  draw(0);
  return {map, draw};
}

function makeQrMaterial() {
  if (WORLD.qrMaterial) return WORLD.qrMaterial;
  const size = 84, modules = 21, cell = size / modules, canvas = cvs(size, size), x = canvas.getContext('2d');
  x.fillStyle = '#f1f6e9'; x.fillRect(0, 0, size, size);
  x.fillStyle = '#10221f';
  const finder = (ox, oy) => {
    x.fillRect(ox * cell, oy * cell, cell * 7, cell * 7);
    x.fillStyle = '#f1f6e9'; x.fillRect((ox + 1) * cell, (oy + 1) * cell, cell * 5, cell * 5);
    x.fillStyle = '#10221f'; x.fillRect((ox + 2) * cell, (oy + 2) * cell, cell * 3, cell * 3);
  };
  finder(0, 0); finder(14, 0); finder(0, 14);
  for (let row = 0; row < modules; row++) for (let col = 0; col < modules; col++) {
    const inFinder = (col < 8 && row < 8) || (col > 12 && row < 8) || (col < 8 && row > 12);
    if (!inFinder && ((row * 13 + col * 7 + row * col) % 5 < 2)) x.fillRect(col * cell, row * cell, cell, cell);
  }
  WORLD.qrMaterial = new THREE.MeshBasicMaterial({map:tx(canvas,{srgb:false}),toneMapped:false});
  WORLD.qrGeometry = new THREE.PlaneGeometry(.46,.46);
  return WORLD.qrMaterial;
}

function buildCityBuilding() {
  const tower = new THREE.Group();
  tower.name = 'Revoltz tower';
  WORLD.building = tower;
  WORLD.floorLights = [];
  WORLD.floorMotion = [];
  WORLD.roomLights = [];
  WORLD.fixtureHalos = [];
  scene.add(tower);
  const frame = boxBatches(tower);
  const steel = cityMat(0x3a5660,.32,.62);
  const frameLight = cityMat(0xa5c4c5,.26,.45);
  const stone = cityMat(0x34494f,.71,.12);
  const threshold = cityMat(0x584a41,.67,.17);
  const facade = new THREE.MeshStandardMaterial({
    color:0x7db4bb, emissive:0x285862, emissiveIntensity:.92,
    envMap:WORLD.facadeEnvironment.texture, envMapIntensity:.92,
    roughness:.34, metalness:.34, transparent:true, opacity:.56, depthWrite:true
  });
  const totalHeight = FLOOR_HEIGHT * FLOOR_NAMES.length;
  const grain = cvs(LOW ? 128 : 256, LOW ? 128 : 256);
  const ctx = grain.getContext('2d');
  const size = grain.width;
  const rnd = mulberry32(479);
  ctx.fillStyle = '#77726a';
  ctx.fillRect(0,0,size,size);
  for (let y=0; y<size; y+=size/8) {
    ctx.fillStyle = 'rgba(8,10,11,' + (.035 + rnd()*.13) + ')';
    ctx.fillRect(0,y,size,size/8);
    ctx.fillStyle = '#4d4b47';
    ctx.fillRect(0,y,size,1);
    const joint = (y*3)%size;
    ctx.fillRect(joint,y,1,size/8);
  }
  for (let i=0; i<(LOW?240:600); i++) {
    ctx.fillStyle = rnd()>.55 ? '#888178' : '#655f55';
    ctx.fillRect(rnd()*size,rnd()*size,1+rnd()*8,.65);
  }
  WORLD.floorMap = tx(grain,{repeat:[4,4]});
  const front = -21;
  const rear = -43.5;
  const depth = front-rear;
  const middle = (front+rear)/2;
  for (const x of [-13.5,13.5]) {
    frame.add(steel,.22,totalHeight+.7,.22,x,totalHeight/2,front+.04);
    frame.add(steel,.21,totalHeight,.22,x,totalHeight/2,rear);
  }
  for (const x of [-13.5,-10.8,-8.1,-5.4,-2.7,0,2.7,5.4,8.1,10.8,13.5]) {
    frame.add(frameLight,.075,totalHeight,.13,x,totalHeight/2,front+.13);
  }
  for (let i=0; i<FLOOR_NAMES.length; i++) {
    const y = i*FLOOR_HEIGHT;
    frame.add(steel,27.36,.32,.48,0,y+.08,front+.04);
    frame.add(frameLight,27.36,.048,.18,0,y+.24,front+.31);
    frame.add(facade, i===0?19.85:26.96, i===0?5.82:6.03,.062,i===0?3.51:0,y+3.26,front+.045);
    if(i===0) frame.add(facade,2.13,5.82,.062,-12.49,y+3.26,front+.045);
    for (const x of [-13.52,13.52]) {
      frame.add(steel,.30,.29,depth,x,y+.13,middle);
      for (let z=front-3; z>rear; z-=LOW?6:3) frame.add(frameLight,.15,6.08,.065,x,y+3.15,z);
    }
    buildFloor(frame, i, stone, steel, threshold, rear);
  }
  frame.add(stone,28,.48,depth+.8,0,totalHeight+.05,middle);
  frame.add(frameLight,27.7,.11,.22,0,totalHeight+.35,front);
  frame.add(new THREE.MeshBasicMaterial({color:0x0b2228}),15.2,2.44,.28,0,totalHeight-1.52,front+.36);
  const sign = cityText('REVOLTZ', 15.0, 3.0, '#efffc5', 182);
  sign.position.set(0,totalHeight-1.46,front+.55);
  WORLD.towerSign = sign;
  tower.add(sign);
  frame.finish();
}

function buildFloor(frame, index, stone, steel, threshold, rear) {
  const y = index * FLOOR_HEIGHT;
  const room = new THREE.Group();
  room.name = FLOOR_NAMES[index];
  WORLD.building.add(room);
  const boxes = boxBatches(room);
  const colors = [0xb29068,0xd09253,0x7eb09d,0xcb976d,0x8aaeb0,0xa9b48a,0xcaab73];
  const palette = ['#a8c1ac','#efad6b','#a4d9c7','#eac091','#9ec9cb','#c2d79f','#f2cb94'];
  const tint = colors[index];
  const warm = new THREE.MeshStandardMaterial({color:0xe6c998,emissive:tint,emissiveIntensity:.82,roughness:.61});
  const screen = new THREE.MeshStandardMaterial({color:0x3d625f,emissive:0x78e7c9,emissiveIntensity:.72,roughness:.38});
  const wood = cityMat(index===1 ? 0x76543c : 0x68564a,.66,.02);
  const fabric = cityMat(index===6 ? 0x556b57 : 0x344d52,.91,.01);
  const wall = cityMat(0x3f5054,.8,.03);
  const floorWash = new THREE.MeshStandardMaterial({color:0x879b94,map:WORLD.floorMap,emissive:0x70472e,emissiveIntensity:.42,roughness:.76});
  const qrMaterial = index === 1 ? makeQrMaterial() : null;
  WORLD.floorLights.push([warm,screen,floorWash]);
  const ceilingGlow = new THREE.PointLight(index % 2 ? 0xffbd78 : 0xffd09a, LOW ? .86 : 1.18, LOW ? 13 : 17, 2);
  ceilingGlow.position.set(index % 2 ? -2.6 : 2.6, y + 5.2, -30.4);
  room.add(ceilingGlow); WORLD.roomLights.push(ceilingGlow);
  boxes.add(warm,20.0,.035,18.2,3.15,y+6.15,-32.18);
  // The front-left slab cut-out is continuous from lobby to rooftop.
  frame.add(stone,20.4,.26,22.4,3.26,y-.1,-32.23);
  frame.add(stone,6.4,.26,14.8,-10.12,y-.1,-36.1);
  frame.add(threshold,1.0,.26,7.6,-13.02,y-.1,-24.7);
  if(index===0) frame.add(stone,6.4,.32,7.6,-10.12,y-.14,-24.7);
  frame.add(steel,.11,FLOOR_HEIGHT,.12,-12.6,y+3.2,-22.4);
  frame.add(steel,.11,FLOOR_HEIGHT,.12,-7.05,y+3.2,-22.4);
  frame.add(warm,.047,5.9,.06,-12.4,y+3.13,-22.35);
  frame.add(warm,.047,5.9,.06,-7.22,y+3.13,-22.35);
  frame.add(steel,.15,.11,7.1,-7.05,y+1.05,-24.8);
  frame.add(steel,.13,1.05,.12,-7.05,y+.52,-28.1);
  frame.add(steel,.13,1.05,.12,-7.05,y+.52,-22.1);
  if(index<6) {
    boxes.add(wall,27.0,5.9,.26,0,y+3,rear+.22);
    boxes.add(floorWash,19.6,.065,21.6,3.15,y+.055,-32.18);
  } else {
    // The contact floor is a sheltered sky lounge with an open skyline edge.
    boxes.add(wall,27.0,1.12,.23,0,y+.55,rear+.24);
    boxes.add(wall,8.25,4.65,.25,3.5,y+2.35,rear+.33);
    boxes.add(floorWash,19.6,.065,21.6,3.15,y+.055,-32.18);
    // A dim ceiling plane and recessed washes give the upper room depth.
    boxes.add(stone,20.4,.16,21.6,3.15,y+6.27,-32.18);
    boxes.add(warm,13.6,.026,.09,2.2,y+6.12,-26.3);
    boxes.add(warm,11.4,.026,.09,2.2,y+6.12,-36.8);
  }
  for (let strip=0; strip<(LOW?3:5); strip++) {
    const z = -25.7 - strip*(LOW?5.1:3.1);
    boxes.add(steel,14.8,.12,.22,2.2,y+5.95,z);
    boxes.add(warm,14.55,.025,.105,2.2,y+5.87,z);
  }
  for (let place=0; place<(LOW?3:6); place++) {
    const x = place%3 * 4.05 + .95;
    const z = -31.4 - Math.floor(place/3)*6.35 - (index%2)*.65;
    const wide = index===3 ? 3.05 : 2.1;
    boxes.add(wood,wide,.115,1.42,x,y+1.02,z);
    for(const side of [-1,1]) boxes.add(steel,.085,1.0,1.08,x+side*(wide/2-.18),y+.52,z);
    boxes.add(fabric,.59,.11,.58,x+.18,y+.6,z+1.08);
    boxes.add(fabric,.59,.58,.10,x+.18,y+.77,z+1.36);
    boxes.add(steel,.065,.5,.065,x+.18,y+.30,z+1.08);
    if(index!==1 && index!==6) {
      boxes.add(steel,.96,.58,.085,x,y+1.47,z-.26);
      boxes.add(screen,.85,.45,.035,x,y+1.49,z-.207);
      boxes.add(steel,.07,.22,.08,x,y+1.14,z-.27);
      boxes.add(steel,.50,.032,.18,x,y+1.098,z+.27);
    } else {
      boxes.add(warm,.14,.32,.14,x-.58,y+1.24,z-.15);
      boxes.add(screen,.43,.055,.35,x+.50,y+1.12,z+.2);
    }
    if (index === 1 && qrMaterial) {
      const qr = new THREE.Mesh(WORLD.qrGeometry, qrMaterial);
      qr.rotation.x = -Math.PI / 2;
      qr.position.set(x, y + 1.145, z - .08);
      room.add(qr);
    }
  }
  if (index === 2) {
    boxes.add(wood,5.4,1.02,.9,2.8,y+.54,-27.25);
    boxes.add(steel,5.15,.055,.72,2.8,y+1.08,-27.25);
    boxes.add(screen,1.75,.9,.08,2.8,y+1.62,-27.72);
    const clinicSign = cityText('CLINICTAP',4.6,1.02,'#b8e7d2',68);
    clinicSign.position.set(.4,y+4.62,rear+.45); room.add(clinicSign);
  }
  if (index === 3) {
    for (const x of [-4.9, .2, 5.3]) {
      boxes.add(wood,3.7,.12,1.35,x,y+.92,-28.2);
      boxes.add(screen,1.15,.72,.06,x,y+1.48,-28.84);
      boxes.add(steel,.08,.9,.08,x,y+.44,-28.2);
    }
    const studioSign = cityText('WEB STUDIO',5.8,1.02,'#d5e9dc',64);
    studioSign.position.set(.4,y+4.62,rear+.45); room.add(studioSign);
  }
  if (index === 4) {
    /* The pricing floor opens onto a compact procedural skyline. It uses the
       existing low-poly batches and warm window material, so the rooftop adds
       atmosphere without adding image weight. */
    const skyline = [
      [-11,2.8,2.2],[-8.2,4.4,2.8],[-4.8,2.2,2.0],[-1.4,5.1,3.1],[2.6,3.4,2.4],
      [6.1,4.8,2.7],[9.7,2.6,2.1],[12.1,3.8,2.4]
    ];
    skyline.forEach(([xPos,height,width], buildingIndex) => {
      const zPos = -22.6 - (buildingIndex % 2) * 1.2;
      boxes.add(wall,width,height,.45,xPos,y+.12+height/2,zPos);
      for (let row=0; row<2; row++) for (let col=0; col<2; col++) {
        if ((row + col + buildingIndex) % 3 === 0) continue;
        boxes.add(warm,.16,.22,.035,xPos-width/2+.45+col*(width*.38),y+.55+row*(height*.28),zPos-.24);
      }
    });
    boxes.add(steel,26.4,.08,.12,0,y+.18,-21.9);
  }
  // Recessed rear joinery and a furnished foreground give the room multiple depth planes.
  if (index < 6) {
    for (const x of [-10.5,-7.4,-4.3,6.4,9.5,12.6]) {
      boxes.add(wood,.12,4.7,.25,x,y+2.48,rear+.42);
      boxes.add(steel,.085,.08,.35,x,y+.17,rear+.5);
    }
    boxes.add(wood,5.8,.38,.46,-5.7,y+.85,rear+.61);
    boxes.add(warm,5.8,.027,.075,-5.7,y+1.07,rear+.68);
  }
  const loungeX = -2.9, loungeZ = -33.6;
  boxes.add(wood,3.2,.13,1.44,loungeX,y+.41,loungeZ);
  boxes.add(fabric,2.95,.22,1.22,loungeX,y+.58,loungeZ+.04);
  boxes.add(fabric,2.97,.69,.29,loungeX,y+.82,loungeZ-.59);
  for (const edge of [-1,1]) {
    boxes.add(fabric,.22,.36,1.35,loungeX+edge*1.48,y+.75,loungeZ);
    boxes.add(steel,.095,.28,1.14,loungeX+edge*1.37,y+.17,loungeZ);
  }
  boxes.add(wood,1.95,.115,.76,loungeX+.21,y+.49,loungeZ+2.03);
  boxes.add(steel,.70,.36,.49,loungeX+.21,y+.25,loungeZ+2.03);
  const tablet = new THREE.Mesh(new THREE.BoxGeometry(.48,.045,.31),screen);
  tablet.position.set(loungeX+.37,y+.56,loungeZ+2.02);
  room.add(tablet);
  boxes.add(warm,.15,.22,.15,loungeX-.40,y+.66,loungeZ+2.09);
  const art = roomPanel(FLOOR_NAMES[index],index,palette[index]);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(7.9,3.65),
    new THREE.MeshBasicMaterial({map:art.map,toneMapped:false,transparent:true}));
  if (index === 4) panel.rotation.y = 0;
  WORLD.floorMotion.push({panel,tablet,draw:art.draw,phase:-1,tabletY:tablet.position.y,solid:index===5});
  // The contact wall projects toward the camera; keep its panel in front of the wall face.
  panel.position.set(.8,y+2.76,rear+(index===6?.62:.43));
  room.add(panel);
  boxes.add(warm,7.9,.045,.13,.8,y+4.68,rear+.42);
  boxes.add(wood,4.8,.75,.64,.8,y+.41,rear+.75);
  for (const x of [-4.9,11.4]) {
    boxes.add(wood,.62,.57,.62,x,y+.32,-40.8);
    boxes.add(fabric,.35,1.24,.35,x,y+1.15,-40.8);
    if (index!==6) boxes.add(warm,.034,2.4,.04,x,y+2.9,rear+.4);
  }
  boxes.finish();
}

function makeWalkInFigure() {
  const figure = new THREE.Group();
  const silhouette = new THREE.MeshBasicMaterial({color:0x071013});
  const rim = new THREE.MeshBasicMaterial({color:0x8cae86});
  const head = new THREE.Mesh(new THREE.SphereGeometry(.31,10,8),silhouette);
  head.position.y = 2.55; figure.add(head);
  cityBox(figure,.62,1.15,.32,0,1.62,0,silhouette);
  cityBox(figure,.07,1.12,.04,-.32,1.62,.17,rim);
  for (const x of [-.38,.38]) cityBox(figure,.17,1.05,.19,x,1.55,0,silhouette);
  const legs = [-.19,.19].map(x => {
    const pivot = new THREE.Group(); pivot.position.set(x,1.08,0); figure.add(pivot);
    cityBox(pivot,.2,1.06,.22,0,-.53,0,silhouette); return pivot;
  });
  figure.userData.legs = legs;
  return figure;
}
function buildWalkInFigure() {
  /* One visitor, one route: the same low-poly figure leads from the street
     through each floor and ends at the reception desk. */
  const figure = makeWalkInFigure(); scene.add(figure); WORLD.walker = figure;
  figure.position.set(-5.2,0,8);
}
function buildCityAtmosphere() {
  const rnd=mulberry32(500), n=LOW_MEMORY ? 24 : 36, p=new Float32Array(n*3);
  for(let i=0;i<n;i++) { p[i*3]=(rnd()-.5)*70;p[i*3+1]=rnd()*30;p[i*3+2]=-10-rnd()*80; }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(p,3));
  const dust=new THREE.Points(geo,new THREE.PointsMaterial({color:0xffd8a8,size:.028,transparent:true,opacity:.13,sizeAttenuation:true,depthWrite:false}));
  scene.add(dust);
  WORLD.haze=[];
}

/* ====================================================== atmosphere accents */
/* These are deliberately one small, disposable layer. No images or second
   renderer are involved; every texture below is painted into an offscreen 2D
   canvas and uploaded through the existing texture helper. */
function texFloorPool() {
  const S = 256, c = cvs(S,S), x = c.getContext('2d');
  const g = x.createRadialGradient(S*.5,S*.45,0,S*.5,S*.45,S*.5);
  g.addColorStop(0,'rgba(255,174,92,.34)');
  g.addColorStop(.24,'rgba(236,135,63,.18)');
  g.addColorStop(.62,'rgba(194,93,45,.055)');
  g.addColorStop(1,'rgba(110,52,30,0)');
  x.fillStyle = g; x.fillRect(0,0,S,S);
  return c;
}

function addWarmFixtures(group) {
  const frameMat = new THREE.MeshStandardMaterial({
    color:0x2e3939, emissive:0x28160f, emissiveIntensity:.32,
    roughness:.64, metalness:.18
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color:0x6a3821, emissive:0xff8a4e, emissiveIntensity:2.15,
    roughness:.54, metalness:.08
  });
  const haloMap = tx(texGlow('rgba(255,210,138,1)','rgba(255,150,74,.40)'),{srgb:false});
  const haloMaterial = new THREE.SpriteMaterial({map:haloMap,color:0xffc07b,transparent:true,opacity:.34,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false});
  const xs = MOBILE ? [-2.6, 4.6] : [-7.2, 0, 7.2];
  for (let floor = 0; floor < FLOOR_NAMES.length; floor++) xs.forEach(x => {
    const fixture = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,.78,6),frameMat);
    stem.position.y = .39; fixture.add(stem);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.27,.2,.10,8),frameMat);
    cap.position.y = -.02; fixture.add(cap);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(.18,.24,.38,8),lampMat);
    lamp.position.y = -.25; fixture.add(lamp);
    const halo = new THREE.Sprite(haloMaterial);
    halo.position.set(0,-.27,.02); halo.scale.set(2.2,2.2,1); fixture.add(halo);
    WORLD.fixtureHalos.push(halo);
    fixture.position.set(x, floor * FLOOR_HEIGHT + 5.85, -28.2);
    fixture.traverse(node => { node.castShadow = false; node.receiveShadow = false; });
    group.add(fixture);
  });
}

function addFloorPools(group) {
  const map = tx(texFloorPool(),{srgb:false});
  const material = new THREE.MeshBasicMaterial({
    map, transparent:true, opacity:.7, depthWrite:false,
    blending:THREE.AdditiveBlending, toneMapped:false
  });
  for (let floor = 0; floor < FLOOR_NAMES.length; floor++) {
    const y = floor * FLOOR_HEIGHT + .035;
    const pools = MOBILE ? [[-2.6,-28.2,3.4,2.3],[4.6,-28.2,3.4,2.3]] : [[-7.2,-28.2,3.8,2.5],[0,-28.2,3.8,2.5],[7.2,-28.2,3.8,2.5]];
    pools.forEach(([x,z,w,d]) => {
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(w,d),material);
      pool.rotation.x = -Math.PI/2;
      pool.position.set(x,y,z);
      pool.renderOrder = 1;
      group.add(pool);
    });
  }
}

function buildRain(group) {
  if (REDUCE) return;
  const count = LOW || MOBILE ? 20 : 40;
  const positions = new Float32Array(count*6);
  const random = mulberry32(0x7a1d);
  const data = {x:new Float32Array(count), y:new Float32Array(count), z:new Float32Array(count), speed:new Float32Array(count), phase:new Float32Array(count)};
  for (let i=0;i<count;i++) {
    data.x[i] = -22 + random()*44;
    data.y[i] = 8.0 + random()*14;
    data.z[i] = -70 + random()*18;
    data.speed[i] = .48 + random()*.18; data.phase[i] = random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  const material = new THREE.LineBasicMaterial({color:0xb9e7e5,transparent:true,opacity:.13,depthWrite:false,blending:THREE.AdditiveBlending});
  const rain = new THREE.LineSegments(geometry,material);
  rain.frustumCulled = false; rain.visible = false;
  rain.userData = data; group.add(rain); WORLD.rain = rain;
  updateRain();
}

function updateRain() {
  const rain = WORLD.rain;
  if (!rain) return;
  const visible = !REDUCE && !PERF.simplified && RIG.smooth > .72 && RIG.smooth < 1.55;
  rain.visible = visible;
  if (!visible) return;
  const data = rain.userData, positions = rain.geometry.attributes.position.array;
  for (let i=0;i<data.x.length;i++) {
    const y = 18.0 - ((clock*data.speed[i] + data.phase[i]) % 1) * 14.0;
    const k = i*6;
    positions[k] = data.x[i]; positions[k+1] = y; positions[k+2] = data.z[i];
    positions[k+3] = data.x[i] + .12;
    positions[k+4] = y - .62; positions[k+5] = data.z[i];
  }
  rain.geometry.attributes.position.needsUpdate = true;
}

function addCenterpiece(group) {
  const sculpture = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({color:0x263737,emissive:0x25140d,emissiveIntensity:.38,roughness:.48,metalness:.52});
  const glow = new THREE.MeshStandardMaterial({color:0x6d3b20,emissive:0xff9958,emissiveIntensity:1.9,roughness:.5,metalness:.08});
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,1.7,6),dark); rod.position.y=.85; sculpture.add(rod);
  const crown = new THREE.Mesh(new THREE.TorusGeometry(.72,.055,6,16),dark); crown.rotation.x=Math.PI/2; crown.position.y=.12; sculpture.add(crown);
  const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(.48,1),glow); lantern.position.y=-.28; sculpture.add(lantern);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(.58,.7,.12,8),dark); base.position.y=-.72; sculpture.add(base);
  sculpture.position.set(-1.0,5.25,-32.0);
  sculpture.traverse(node => { node.castShadow=false; node.receiveShadow=false; });
  group.add(sculpture); WORLD.centerpiece = sculpture;
}

function updateCenterpiece() {
  const sculpture = WORLD.centerpiece;
  if (!sculpture) return;
  const visible = REDUCE || (RIG.smooth > .38 && RIG.smooth < 1.72 && !PERF.simplified);
  sculpture.visible = visible;
  if (REDUCE) { sculpture.rotation.set(0,0,0); return; }
  if (visible) {
    sculpture.rotation.z = Math.sin(clock*.18) * .028;
    sculpture.rotation.x = Math.sin(clock*.12 + .7) * .012;
  } else sculpture.rotation.set(0,0,0);
}

function buildAtmosphereEffects() {
  const group = new THREE.Group(); group.name = 'original atmosphere accents';
  scene.add(group); WORLD.atmosphere = group;
  addWarmFixtures(group); addFloorPools(group); buildRain(group); addCenterpiece(group);
}

function updateAtmosphereEffects() {
  updateRain(); updateCenterpiece();
}

function disposeAtmosphereEffects() {
  const group = WORLD.atmosphere;
  if (!group) return;
  scene?.remove(group);
  const materials = new Set();
  group.traverse(node => {
    node.geometry?.dispose();
    if (node.material) {
      const list = Array.isArray(node.material) ? node.material : [node.material];
      list.forEach(material => {
        if (materials.has(material)) return;
        materials.add(material); material.map?.dispose(); material.dispose();
      });
    }
  });
  WORLD.atmosphere = null; WORLD.rain = null; WORLD.centerpiece = null;
}

const JOBS = [
  ['Lighting the street', () => { initGL(); WORLD.uT = {value:0}; buildRig(); buildCityLights(); }],
  ['Opening the street', () => buildCityStreet()],
  ['Setting reflections', () => buildFacadeEnvironment()],
  ['Raising Revoltz', () => buildCityBuilding()],
  ['Adding atmosphere', () => buildAtmosphereEffects()],
  ['Entering the building', () => buildWalkInFigure()],
  ['Filling the air', () => { buildWordmark(); if (!LOW) { buildCityAtmosphere(); buildWisps(); } }],
  ['Finishing the frame', () => {
    initPost();
    if (cardEffects) buildCards();
    measure();
    if (WANT_SHADOW && WORLD.key) { WORLD.key.shadow.autoUpdate = false; WORLD.key.shadow.needsUpdate = true; }
  }]
];

let revealed = false, failed = false, watchdog = 0, contextLost = false;
const desktopEffects = !REDUCE && matchMedia('(min-width:821px) and (hover:hover) and (pointer:fine)').matches;
const cardEffects = !REDUCE && matchMedia('(min-width:621px)').matches;
function boot() {
  // A stalled font promise, scene job, or first frame must never hold the page hostage.
  watchdog = window.__revoltzLoaderTimeout;
  if (window.__revoltzLoaderTimedOut) return fallback(new Error('Scene startup timed out'));
  try {
    wireFaq();
    if (document.documentElement.classList.contains('preloader-skip')) preEl.classList.add('done');
    else setTimeout(() => preEl.classList.add('done'), 900);
    if (REDUCE) { measure(); wireNav(); fallback(new Error('Reduced motion')); return; }
    wireReveals(); wireForegroundStages(); wireNav(); wireSpotlights(); wireTouchFeedback();
    if (desktopEffects) {
      wireCursor();
      makeGrain();
      $$('.opening-scroll,.fin .cta').forEach(link => {
        link.addEventListener('pointermove',event => {
          const bounds = link.getBoundingClientRect();
          const x = (event.clientX-bounds.left)/bounds.width-.5;
          const y = (event.clientY-bounds.top)/bounds.height-.5;
          link.style.setProperty('--mag-x',clamp(x*10,-5,5)+'px');
          link.style.setProperty('--mag-y',clamp(y*10,-5,5)+'px');
        });
        link.addEventListener('pointerleave',() => {
          link.style.removeProperty('--mag-x');
          link.style.removeProperty('--mag-y');
        });
      });
    }
    let i = 0;
    const step = () => {
      if (failed) return;
      const j = JOBS[i];
      const done = () => {
        if (failed) return;
        i++;
        const p = i / JOBS.length;
        preFill.style.right = ((1 - p) * 100).toFixed(1) + '%';
        if (i < JOBS.length) setTimeout(step, 16);
        else { try { start(); } catch (err) { fallback(err); } }
      };
      try {
        const r = j[1]();
        (r && typeof r.then === 'function') ? r.then(done, fallback) : done();
      } catch (err) { fallback(err); }
    };
    setTimeout(step, 60);
  } catch (err) { fallback(err); }
}

function fallback(err) {
  if (failed) return;
  failed = true;
  clearTimeout(watchdog);
  disposeAtriumDust();
  disposeAtmosphereEffects();
  stopRendering();
  console.error('[revoltz] showing static chapter posters', err);
  document.documentElement.classList.add('no-webgl');
  document.body.classList.add('no-webgl');
  document.documentElement.classList.remove('cursor-active','cursor-hover');
  document.body.classList.remove('scene-active', 'scene-rendered', 'wordmark-live');
  document.dispatchEvent(new Event('revoltz-static'));
  preEl.classList.add('done');
  $$('[data-rv], .mask-line').forEach(e => e.classList.add('rv-in'));
  window.__revoltz = { fallback: true, error: String(err && err.message || err) };
}

function start() {
  document.body.classList.add('scene-active');
  let sceneResizeObserver = null;
  if ('ResizeObserver' in window) {
    sceneResizeObserver = new ResizeObserver(scheduleResize);
    sceneResizeObserver.observe(canvas.parentElement || canvas);
  }
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    contextLost = true;
    try { sessionStorage.setItem('revoltz-context-scroll', String(scrollY)); } catch (_) {}
    stopRendering();
    document.documentElement.classList.add('no-webgl');
    document.body.classList.add('no-webgl');
    document.body.classList.remove('scene-active', 'scene-rendered', 'wordmark-live');
    document.dispatchEvent(new Event('revoltz-static'));
    preEl.classList.add('done');
  }, { passive: false });
  canvas.addEventListener('webglcontextrestored', () => {
    if (contextLost) location.reload();
  });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', event => {
    if (event.matches) { disposeAtriumDust(); fallback(new Error('Reduced motion')); }
  });
  const onResize = () => { if (!failed) scheduleResize(); };
  const onVisibilityChange = () => document.hidden ? stopRendering() : resumeRendering();
  addEventListener('resize', onResize, { passive: true });
  document.addEventListener('visibilitychange', onVisibilityChange);
  // An embedded page can be out of view while its document remains visible.
  const sceneObserver = new IntersectionObserver(entries => {
    sceneOnscreen = entries[0].isIntersecting;
    sceneOnscreen ? resumeRendering() : stopRendering();
  });
  sceneObserver.observe($('#gl'));
  addEventListener('pagehide', () => {
    stopRendering(); sceneObserver.disconnect(); sceneResizeObserver?.disconnect();
    removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  }, { passive: true });
  addEventListener('pageshow', () => {
    sceneObserver.observe($('#gl')); sceneResizeObserver?.observe(canvas.parentElement || canvas);
    addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    resumeRendering();
  }, { passive: true });
  resize();
  try {
    const restoredScroll = sessionStorage.getItem('revoltz-context-scroll');
    if (restoredScroll !== null) {
      sessionStorage.removeItem('revoltz-context-scroll');
      scrollTo(0, Math.max(0, Number(restoredScroll) || 0));
    }
  } catch (_) {}

  const shot = Q.get('shot');
  if (shot !== null) {
    const index = clamp(parseInt(shot, 10) || 0, 0, SECS.length - 1);
    scrollTo(0, anchors[index]);
    $$('[data-rv], .mask-line').forEach(el => el.classList.add('rv-in'));
  }
  RIG.smooth = RIG.prog = progressFor(scrollY);
  running = true;
  tPrev = performance.now();
  INTRO.t0 = shot === null ? tPrev : 0;
  RIG.intro = shot === null ? 0 : 1;
  WORD.reveal = shot === null ? .12 : 1.2;
  queue();
  window.__revoltz = { RIG: RIG, WORLD: WORLD, WORD: WORD, CAM: CAM, POST: POST, renderer: renderer, scene: scene, camera: camera, anchors: () => anchors };
}

window.__revoltzFallback = fallback;
boot();
}

startCinematic();
