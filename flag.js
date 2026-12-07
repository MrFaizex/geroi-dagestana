/* Флаг России за гербом Дагестана.
   Полотно с правильными полосами (белая, синяя, красная), складками и бликом от курсора.
   Если JS отключён, CSS показывает статичный флаг. */
(() => {
  'use strict';
  const cv = document.getElementById('flagCanvas');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  if (!ctx) return;

  const reduceMq = matchMedia('(prefers-reduced-motion: reduce)');
  const L = window.DAGLIGHT || { x: 0, y: 0, on: false, fine: false };
  const TILT = -6 * Math.PI / 180;           // наклон полотна, как в CSS
  const COLORS = ['#e9eef9', '#0a3cb4', '#cc2a36'];   // чуть приглушены, чтобы ткань сидела в ночной сцене

  let W = 0, H = 0, dpr = 1, visible = true, running = false, raf = 0, last = 0;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, document.documentElement.classList.contains('lite') ? 1 : 1.5);
    const w = Math.max(1, Math.round(cv.clientWidth * dpr));
    const h = Math.max(1, Math.round(cv.clientHeight * dpr));
    if (w !== W || h !== H) { W = cv.width = w; H = cv.height = h; }
    draw(performance.now() / 1000);
  }

  function draw(t) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);

    const mx = W * 0.06, my = H * 0.14;
    const fw = W - mx * 2, fh = Math.min(H - my * 2, fw * 2 / 3);
    const top = (H - fh) / 2;
    const amp = fh * 0.062;
    const step = Math.max(2, Math.round(3 * dpr));
    const n = Math.ceil(fw / step);
    const sh = fh / 3;

    for (let i = 0; i < n; i++) {
      const x = mx + i * step;
      const u = (i + 0.5) / n;
      const env = 0.2 + 0.8 * u;                              // у древка полотно почти неподвижно
      const ph = u * Math.PI * 2.7 - t * 1.6;
      const ph2 = u * Math.PI * 1.3 - t * 0.9 + 1.3;
      const dy = (Math.sin(ph) * amp + Math.sin(ph2) * amp * 0.45) * env;
      const slope = (Math.cos(ph) * 0.7 + Math.cos(ph2) * 0.3) * env;   // для света и тени
      const y = top + dy;

      for (let s = 0; s < 3; s++) {
        ctx.fillStyle = COLORS[s];
        ctx.fillRect(x, y + s * sh, step + 1, sh + 1);
      }
      // складки: наклон к «свету» осветляет, от света — затемняет
      ctx.fillStyle = slope > 0 ? 'rgba(2,8,28,' + (slope * 0.42).toFixed(3) + ')'
                                : 'rgba(255,255,255,' + (-slope * 0.24).toFixed(3) + ')';
      ctx.fillRect(x, y, step + 1, fh);
      const silk = Math.pow(Math.max(0, Math.sin(ph + 1.1)), 8) * 0.34 * env;     // шёлковый блик на гребне складки
      if (silk > 0.01) { ctx.fillStyle = 'rgba(255,248,230,' + silk.toFixed(3) + ')'; ctx.fillRect(x, y, step + 1, fh); }
    }

    // Вечерний тон: верх ткани светлее, низ уходит в тень сцены
    const night = ctx.createLinearGradient(0, top, 0, top + fh + amp);
    night.addColorStop(0, 'rgba(60,110,255,0.10)'); night.addColorStop(1, 'rgba(2,6,24,0.42)');
    ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = night; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';

    // Свет курсора: тёплый блик только по ткани
    if (L.fine && L.on) {
      const r = cv.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const dx = L.x - cx, dy = L.y - cy;
      const c = Math.cos(-TILT), s = Math.sin(-TILT);       // обратный поворот в систему canvas
      const px = (dx * c - dy * s) * (cv.clientWidth ? W / cv.clientWidth : 1) + W / 2;
      const py = (dx * s + dy * c) * (cv.clientHeight ? H / cv.clientHeight : 1) + H / 2;
      const rad = Math.max(W, H) * 0.42;
      const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
      g.addColorStop(0, 'rgba(255,238,190,0.62)');
      g.addColorStop(0.35, 'rgba(255,214,130,0.22)');
      g.addColorStop(1, 'rgba(255,214,130,0)');
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    }
    // Мягкие края ткани рисуем прямо в холсте: так браузеру не нужны CSS-маска и фильтр на каждый кадр.
    ctx.save(); ctx.globalCompositeOperation = 'destination-in';
    ctx.translate(W * 0.52, H * 0.5); ctx.scale(1, (H / W) * 1.55);
    const fg = ctx.createRadialGradient(0, 0, W * 0.27, 0, 0, W * 0.5);
    fg.addColorStop(0, 'rgba(0,0,0,1)'); fg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fg; ctx.fillRect(-W, -W, W * 2, W * 2); ctx.restore(); ctx.globalCompositeOperation = 'source-over';
    cv.classList.add('is-drawn');
  }

  function loop(now) {
    raf = 0;
    if (!running) return;
    if (now - last > (document.documentElement.classList.contains('lite') ? 66 : 33)) { last = now; draw(now / 1000); }   // ~30 кадров/с достаточно для ткани
    raf = requestAnimationFrame(loop);
  }
  const start = () => { if (!running) { running = true; raf = requestAnimationFrame(loop); } };
  const stop = () => { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; };
  const sync = () => (visible && !document.hidden && !reduceMq.matches) ? start() : stop();

  new ResizeObserver(resize).observe(cv);
  new IntersectionObserver(es => { visible = es[0].isIntersecting; sync(); }, { threshold: 0 }).observe(cv);
  document.addEventListener('visibilitychange', sync);
  reduceMq.addEventListener && reduceMq.addEventListener('change', sync);

  // При уменьшенной анимации перерисовываем статичный кадр только при движении курсора
  addEventListener('pointermove', () => { if (reduceMq.matches && visible) draw(1.2); }, { passive: true });

  resize();
  sync();
})();
