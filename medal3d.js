/* 3D-медаль «Золотая Звезда» Героя Российской Федерации.
   Чистый WebGL2, без библиотек и CDN.
   Отражения считаются в шейдере трассировкой лучей: луч отражается от грани
   и ищет пересечения со студийными световыми панелями и со светом курсора.
   Если WebGL2 недоступен — остаётся обычное изображение медали. */
(() => {
  'use strict';
  const host = document.getElementById('medal3d');
  const canvas = host && host.querySelector('canvas');
  if (!host || !canvas) return;

  const reduceMq = matchMedia('(prefers-reduced-motion: reduce)');
  const L = window.DAGLIGHT || { x: 0, y: 0, on: false, fine: false };

  const FOV = 28 * Math.PI / 180;
  const CAM_Z = 7.0;
  const VIS_H = 2 * CAM_Z * Math.tan(FOV / 2);   // высота видимой области в мировых единицах
  const Y_CENTER = 0.705;                        // центр медали по вертикали

  /* ---------- геометрия ---------- */
  function buildMesh() {
    const d = [];
    const push = (p, n, u, v, m) => d.push(p[0], p[1] - Y_CENTER, p[2], n[0], n[1], n[2], u, v, m);
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    const tri = (a, b, c, m) => {
      const n = norm(cross(sub(b, a), sub(c, a)));
      push(a, n, 0, 0, m); push(b, n, 0, 0, m); push(c, n, 0, 0, m);
    };
    const quad = (a, b, c, e, m) => { tri(a, b, c, m); tri(a, c, e, m); };

    /* Звезда: пять граненых лучей */
    const R = 1, r = 0.41, zC = 0.22, zO = 0.02, zN = 0.06, zB = -0.09;
    const O = [], N = [];
    for (let k = 0; k < 5; k++) {
      const a = Math.PI / 2 + k * 2 * Math.PI / 5, b = a + Math.PI / 5;
      O.push([R * Math.cos(a), R * Math.sin(a), zO]);
      N.push([r * Math.cos(b), r * Math.sin(b), zN]);
    }
    const C = [0, 0, zC], bev = 0.075;
    const Oi = O.map(p => [p[0] * (1 - bev), p[1] * (1 - bev), p[2] + 0.014]);
    const Ni = N.map(p => [p[0] * (1 - bev * 1.6), p[1] * (1 - bev * 1.6), p[2] + 0.014]);
    for (let k = 0; k < 5; k++) {
      tri(C, Ni[(k + 4) % 5], Oi[k], 0);
      tri(C, Oi[k], Ni[k], 0);
    }
    const loop = [];
    for (let k = 0; k < 5; k++) { loop.push(O[k], N[k]); }
    const Cb = [0, 0, zB];
    const loopI = [];
    for (let k = 0; k < 5; k++) { loopI.push(Oi[k], Ni[k]); }
    for (let i = 0; i < 10; i++) {
      const a = loop[i], b = loop[(i + 1) % 10], ai = loopI[i], bi = loopI[(i + 1) % 10];
      quad(a, b, bi, ai, 0);   // полированная фаска по контуру
      const ab = [a[0], a[1], zB], bb = [b[0], b[1], zB];
      quad(a, b, bb, ab, 2);   // боковая грань
      tri(Cb, ab, bb, 2);      // оборотная сторона
    }

    /* Тор (кольца подвеса) */
    const torus = (cy, rad, tube, edgeOn) => {
      const seg = 44, sides = 14;
      const pt = (i, j) => {
        const u = i / seg * 2 * Math.PI, v = j / sides * 2 * Math.PI;
        let n = [Math.cos(v) * Math.cos(u), Math.cos(v) * Math.sin(u), Math.sin(v)];
        let p = [rad * Math.cos(u) + tube * n[0], rad * Math.sin(u) + tube * n[1], tube * n[2]];
        if (edgeOn) { p = [p[2], p[1], -p[0]]; n = [n[2], n[1], -n[0]]; }
        return [[p[0], p[1] + cy, p[2]], n];
      };
      for (let i = 0; i < seg; i++) for (let j = 0; j < sides; j++) {
        const A = pt(i, j), B = pt(i + 1, j), Cc = pt(i + 1, j + 1), D = pt(i, j + 1);
        [A, B, Cc, A, Cc, D].forEach(q => push(q[0], q[1], 0, 0, 0));
      }
    };
    torus(1.1, 0.1, 0.03, false);
    torus(1.3, 0.1, 0.03, true);

    /* Колодка */
    const yF = 1.8;
    const chamfer = (w, h, c, z) => [
      [w - c, -h, z], [w, -h + c, z], [w, h - c, z], [w - c, h, z],
      [-w + c, h, z], [-w, h - c, z], [-w, -h + c, z], [-w + c, -h, z]
    ].map(p => [p[0], p[1] + yF, p[2]]);
    const strip = (A, B, m) => { for (let i = 0; i < 8; i++) quad(A[i], A[(i + 1) % 8], B[(i + 1) % 8], B[i], m); };
    const L0 = chamfer(0.5, 0.42, 0.13, -0.07), L1 = chamfer(0.5, 0.42, 0.13, 0.0),
          L2 = chamfer(0.48, 0.40, 0.12, 0.045), L3 = chamfer(0.445, 0.365, 0.05, 0.045),
          L4 = chamfer(0.425, 0.345, 0.04, 0.0), L5 = chamfer(0.425, 0.345, 0.04, -0.07);
    strip(L0, L1, 2); strip(L1, L2, 0); strip(L2, L3, 0); strip(L3, L4, 0); strip(L4, L5, 2); strip(L0, L5, 2);

    /* Лента: слегка выпуклая, три полосы бело-сине-красные */
    const rw = 0.44, rh = 0.36, segs = 18;
    const zr = x => 0.028 * (1 - (x / rw) * (x / rw)) - 0.004;
    for (let i = 0; i < segs; i++) {
      const x0 = -rw + 2 * rw * i / segs, x1 = -rw + 2 * rw * (i + 1) / segs;
      const n0 = norm([0.056 * x0 / (rw * rw), 0, 1]), n1 = norm([0.056 * x1 / (rw * rw), 0, 1]);
      const u0 = i / segs, u1 = (i + 1) / segs;
      const v = [[x0, -rh, u0, 0, n0], [x1, -rh, u1, 0, n1], [x1, rh, u1, 1, n1], [x0, rh, u0, 1, n0]];
      [0, 1, 2, 0, 2, 3].forEach(k => {
        const q = v[k];
        push([q[0], q[1] + yF, zr(q[0])], q[4], q[2], q[3], 1);
      });
    }
    return new Float32Array(d);
  }

  /* ---------- матрицы (column-major) ---------- */
  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
    return o;
  };
  const persp = (fov, asp, n, f) => {
    const t = 1 / Math.tan(fov / 2);
    return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]);
  };
  const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
  const rotX = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
  const viewT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -CAM_Z, 1]);

  /* ---------- шейдеры ---------- */
  const VS = `#version 300 es
in vec3 aPos; in vec3 aNor; in vec2 aUv; in float aMat;
uniform mat4 uModel; uniform mat4 uVP;
out vec3 vPos; out vec3 vNor; out vec2 vUv; out float vMat; out vec3 vLocal;
void main(){
  vec4 w = uModel * vec4(aPos, 1.0);
  vPos = w.xyz; vNor = mat3(uModel) * aNor; vUv = aUv; vMat = aMat; vLocal = aPos;
  gl_Position = uVP * w;
}`;

  const FS = `#version 300 es
precision highp float;
in vec3 vPos; in vec3 vNor; in vec2 vUv; in float vMat; in vec3 vLocal;
uniform vec3 uCam; uniform vec3 uLight; uniform float uLightI; uniform float uSweep;
out vec4 outColor;

const vec3 GOLD = vec3(1.0, 0.70, 0.25);

float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}

// Луч против прямоугольной световой панели; размытие растёт с шероховатостью и длиной луча.
vec3 panel(vec3 ro, vec3 rd, vec3 c, vec2 h, float rough, vec3 col){
  vec3 n = normalize(-c);
  float dn = dot(rd, n);
  if (dn > -1e-4) return vec3(0.0);
  float t = dot(c - ro, n) / dn;
  if (t <= 0.0) return vec3(0.0);
  vec3 p = ro + rd * t - c;
  vec3 U = normalize(cross(vec3(0.0, 1.0, 0.0), n));
  vec3 V = cross(n, U);
  vec2 q = vec2(dot(p, U), dot(p, V));
  float bw = 0.04 + rough * t * 0.5;
  vec2 e = smoothstep(vec2(-bw), vec2(bw), h - abs(q));
  return col * e.x * e.y / (1.0 + rough * rough * 8.0);
}

// Луч против сферического источника — свет курсора.
vec3 sphereLight(vec3 ro, vec3 rd, vec3 c, float rad, float rough, vec3 col){
  vec3 oc = c - ro;
  float tc = dot(oc, rd);
  if (tc < 0.0) return vec3(0.0);
  float d = length(oc - rd * tc);
  float w = rad + rough * tc * 0.6 + 0.02;
  return col * exp(-(d * d) / (w * w)) * (rad * rad) / (w * w);
}

vec3 env(vec3 ro, vec3 rd, float rough){
  vec3 e = mix(vec3(0.012, 0.016, 0.03), vec3(0.10, 0.13, 0.19), smoothstep(-0.8, 1.0, rd.y));
  e += vec3(1.0, 0.8, 0.5) * 0.05 * pow(max(rd.z, 0.0), 2.0);
  e += panel(ro, rd, vec3(-3.6, 3.0, 4.6), vec2(1.9, 1.3), rough, vec3(1.0, 0.93, 0.82) * 3.4);
  e += panel(ro, rd, vec3(4.6, 0.4, 4.0), vec2(0.45, 3.2), rough, vec3(0.78, 0.90, 1.0) * 2.2);
  e += panel(ro, rd, vec3(0.3, 6.2, 2.2), vec2(3.2, 1.1), rough, vec3(2.0));
  e += panel(ro, rd, vec3(0.0, -4.2, 3.2), vec2(2.6, 1.0), rough, vec3(1.0, 0.62, 0.30) * 1.3);
  e += panel(ro, rd, vec3(-6.0, 1.2, -1.5), vec2(0.5, 3.0), rough, vec3(1.0, 0.82, 0.55) * 2.6);
  e += panel(ro, rd, vec3(0.0, -1.2, 7.0), vec2(4.0, 0.22), rough, vec3(1.0, 0.95, 0.85) * 2.2);
  e += panel(ro, rd, vec3(uSweep * 7.0, 0.6, 5.2), vec2(0.3, 4.5), rough,
             vec3(7.0) * (1.0 - smoothstep(0.55, 1.0, abs(uSweep))));
  // только для чётких отражений; широкий вклад света считается отдельно (lam)
  if (uLightI > 0.001) e += sphereLight(ro, rd, uLight, 0.3, rough, vec3(1.0, 0.88, 0.66) * 42.0 * uLightI * (1.0 - smoothstep(0.3, 0.6, rough)));
  return e;
}

vec3 aces(vec3 x){ x = max(x, 0.0); return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }

void main(){
  vec3 N = normalize(vNor);
  vec3 V = normalize(uCam - vPos);
  if (dot(N, V) < 0.0) N = -N;
  float ndv = max(dot(N, V), 0.0);
  int m = int(vMat + 0.5);

  vec3 Lv = uLight - vPos;
  float Ld = length(Lv);
  vec3 L = Lv / Ld;
  float lam = min(max(dot(N, L), 0.0) * uLightI / (1.0 + 0.45 * Ld * Ld), 0.7);

  vec3 col;
  if (m == 1) {
    // Лента: плотная шёлковая ткань
    float u = vUv.x, v = vUv.y;
    float w1 = smoothstep(0.3333 - 0.006, 0.3333 + 0.006, u);
    float w2 = smoothstep(0.6667 - 0.006, 0.6667 + 0.006, u);
    vec3 white = vec3(0.90, 0.92, 0.96), blue = vec3(0.0, 0.045, 0.40), red = vec3(0.68, 0.025, 0.015);
    vec3 base = mix(mix(white, blue, w1), red, w2);
    // рубчик ткани гаснет, когда становится мельче пикселя (без муара)
    float fade = 1.0 - smoothstep(0.8, 1.6, fwidth(v * 140.0));
    float rib = 0.5 + 0.5 * sin(v * 140.0);
    float weave = 1.0 - fade * (0.16 * (1.0 - rib) + 0.05 * (1.0 - sin(u * 300.0)) * 0.5);
    N = normalize(N + vec3(0.0, 0.11 * cos(v * 140.0) * fade, 0.0));
    vec3 Lk = normalize(vec3(-0.45, 0.6, 0.65));
    float key = 0.26 + 0.62 * max(dot(N, Lk), 0.0);
    float sheen = pow(1.0 - ndv, 2.5) * 0.22;
    col = base * weave * (key + lam * 0.9)
        + vec3(0.9, 0.92, 1.0) * sheen * 0.5
        + env(vPos, reflect(-V, N), 0.62) * 0.09;
  } else {
    float rough = (m == 2) ? 0.34 : 0.17;
    // микрорельеф: шлифовка вдоль луча и редкие царапины
    float brush = vnoise(vec2(vLocal.x * 4.0, vLocal.y * 120.0)) - 0.5;
    float grain = vnoise(vLocal.xy * 60.0 + vLocal.z * 40.0) - 0.5;
    float scr = smoothstep(0.93, 1.0, vnoise(vec2(vLocal.x * 9.0 + vLocal.y * 4.0, vLocal.y * 2.0 - vLocal.x * 7.0) * 14.0));
    N = normalize(N + vec3(grain * 0.035, brush * 0.05, 0.0) * (m == 2 ? 1.6 : 1.0));
    rough = clamp(rough + grain * 0.07 + scr * 0.18, 0.06, 0.6);
    vec3 R = reflect(-V, N);
    vec3 F = GOLD + (vec3(1.0) - GOLD) * pow(1.0 - ndv, 5.0);
    col = env(vPos, R, rough) * F * (1.0 - 0.28 * scr);
    float cav = clamp(1.0 - dot(normalize(vNor), vec3(0.0, 0.0, 1.0)), 0.0, 1.0);
    col *= 1.0 - 0.18 * cav * cav;
    col += GOLD * (0.02 + 0.04 * (N.y * 0.5 + 0.5));
    col += GOLD * env(vPos, N, 0.75) * 0.14;
    col += GOLD * GOLD * lam * 0.55;
  }
  col = pow(aces(col), vec3(1.0 / 2.2));
  outColor = vec4(col, 1.0);
}`;

  /* ---------- инициализация ---------- */
  let gl, prog, vao, count, uni, rafId = 0, running = false, visible = true, started = false;
  let dpr = 1, W = 0, H = 0;
  let yaw = 0, pitch = 0, dragYaw = 0, dragging = false, lastX = 0;
  let lightI = 0, lx = 0, ly = 0, lz = 2.2;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  function init() {
    gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) return false;
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (err) { console.warn('[medal3d]', err); return false; }

    const data = buildMesh();
    count = data.length / 9;
    vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    [['aPos', 3, 0], ['aNor', 3, 12], ['aUv', 2, 24], ['aMat', 1, 32]].forEach(a => {
      const loc = gl.getAttribLocation(prog, a[0]);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, a[1], gl.FLOAT, false, 36, a[2]);
    });
    uni = {};
    ['uModel', 'uVP', 'uCam', 'uLight', 'uLightI', 'uSweep'].forEach(n => { uni[n] = gl.getUniformLocation(prog, n); });
    gl.useProgram(prog);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
    resize();
    return true;
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, (navigator.deviceMemory && navigator.deviceMemory <= 2) ? 1 : 2);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (w !== W || h !== H) { W = canvas.width = w; H = canvas.height = h; }
    if (gl) gl.viewport(0, 0, W, H);
  }

  /* ---------- кадр ---------- */
  const smooth = (a, b, k) => a + (b - a) * k;

  function frame(now) {
    rafId = 0;
    if (!running) return;
    const t = now / 1000;
    const rect = canvas.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    const calm = reduceMq.matches;
    const pxUnit = rect.height / VIS_H || 1;

    // Наклон за курсором + медленное покачивание
    let ty = 0, tp = 0;
    if (L.fine && L.on) {
      ty = Math.max(-1, Math.min(1, (L.x - cx) / (innerWidth * 0.5))) * 0.55;
      tp = Math.max(-1, Math.min(1, -(L.y - cy) / (innerHeight * 0.5))) * 0.26;
    }
    const sway = calm ? 0 : Math.sin(t * 0.7) * 0.3;
    dragYaw *= dragging ? 1 : 0.94;
    yaw = smooth(yaw, ty + sway + dragYaw, 0.07);
    pitch = smooth(pitch, tp + (calm ? 0 : Math.sin(t * 0.5 + 1) * 0.05), 0.07);

    // Свет курсора: в мировых координатах перед медалью
    let targetI = 0, tx, tyw;
    if (L.fine && L.on) {
      targetI = 1;
      tx = Math.max(-6, Math.min(6, (L.x - cx) / pxUnit));
      tyw = Math.max(-7, Math.min(7, -(L.y - cy) / pxUnit));
    } else {
      targetI = calm ? 0 : 0.28;                       // без курсора — мягкий блуждающий свет
      tx = Math.sin(t * 0.5) * 2.4; tyw = Math.cos(t * 0.37) * 2.6 + 0.4;
    }
    lightI = smooth(lightI, targetI, 0.08);
    lx = smooth(lx, tx, 0.18); ly = smooth(ly, tyw, 0.18);

    const sweep = calm ? 1.5 : -1.25 + 2.5 * ((t % 9) / 9);   // бегущий блик по граням

    const model = mul(rotY(yaw), rotX(pitch));
    const vp = mul(persp(FOV, W / H, 0.1, 40), viewT);

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(uni.uModel, false, model);
    gl.uniformMatrix4fv(uni.uVP, false, vp);
    gl.uniform3f(uni.uCam, 0, 0, CAM_Z);
    gl.uniform3f(uni.uLight, lx, ly, lz);
    gl.uniform1f(uni.uLightI, lightI);
    gl.uniform1f(uni.uSweep, sweep);
    gl.drawArrays(gl.TRIANGLES, 0, count);

    if (!started) { started = true; host.classList.add('is-3d'); }
    rafId = requestAnimationFrame(frame);
  }

  function start() { if (running || !gl) return; running = true; rafId = requestAnimationFrame(frame); }
  function stop() { running = false; if (rafId) cancelAnimationFrame(rafId); rafId = 0; }
  function sync() { (visible && !document.hidden) ? start() : stop(); }

  /* ---------- запуск ---------- */
  // Экономия трафика и слабые устройства: остаётся обычная картинка медали
  if (navigator.connection && navigator.connection.saveData) return;
  if (!init()) return;

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(es => { visible = es[0].isIntersecting; sync(); }, { threshold: 0 }).observe(host);
  document.addEventListener('visibilitychange', sync);

  // Вращение перетаскиванием (мышь и касание)
  canvas.addEventListener('pointerdown', e => { dragging = true; lastX = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (dragging) { dragYaw += (e.clientX - lastX) * 0.012; lastX = e.clientX; } });
  ['pointerup', 'pointercancel'].forEach(n => canvas.addEventListener(n, () => { dragging = false; }));

  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); stop(); host.classList.remove('is-3d'); started = false; });
  canvas.addEventListener('webglcontextrestored', () => { if (init()) sync(); });

  sync();
})();
