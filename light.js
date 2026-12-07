/* Свет курсора (только устройства с мышью).
   — мягкое свечение вокруг курсора;
   — карточки, кнопки, герб и панели подсвечиваются в зависимости от расстояния до света;
   — координаты света публикуются в window.DAGLIGHT для 3D-медали и флага. */
(() => {
  'use strict';
  const L = window.DAGLIGHT = { x: -9999, y: -9999, on: false, fine: false };
  const fineMq = matchMedia('(hover: hover) and (pointer: fine)');
  const reduceMq = matchMedia('(prefers-reduced-motion: reduce)');
  L.fine = fineMq.matches;
  if (!L.fine) return;

  document.documentElement.classList.add('has-light');
  const halo = document.createElement('div');
  halo.className = 'cursor-light';
  halo.setAttribute('aria-hidden', 'true');
  document.body.appendChild(halo);

  const SELECTOR = [
    '.hero-emblem', '.hero-card', '.about-card', '.metric', '.panel:not(.quiz-side)', '.question',
    '.memory-item', '.map-location-card', '.archive-card', '.source-notes article', '.btn', '.smallbtn',
    '.iconbtn', '.year-chip', '.search-wrap', '.russia-map-shell', '.map-locations-panel', '.footer-brand'
  ].join(',');
  const RADIUS = 300;                 // дальность действия света, px
  const HALO = 560;                   // диаметр свечения, px

  const seen = new WeakSet();
  const visible = new Set();
  const tracked = new Set();          // всё, за чем наблюдает io (чтобы отпускать удалённые из DOM элементы)
  const io = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (en.isIntersecting) visible.add(en.target);
      else { visible.delete(en.target); setLight(en.target, 0, 0, 0); }
    });
    kick();
  }, { rootMargin: RADIUS + 'px' });

  function scan() {
    tracked.forEach(el => { if (!el.isConnected) { tracked.delete(el); visible.delete(el); io.unobserve(el); } });   // не держим удалённые из DOM элементы
    document.querySelectorAll(SELECTOR).forEach(el => {
      if (seen.has(el)) return;
      seen.add(el);
      el.classList.add('lit');
      tracked.add(el);
      io.observe(el);
    });
  }

  function setLight(el, x, y, p) {
    if (el.__lp === p) return;
    el.__lp = p;
    if (p > 0) { el.style.setProperty('--lx', x.toFixed(1) + 'px'); el.style.setProperty('--ly', y.toFixed(1) + 'px'); }
    el.style.setProperty('--lp', p.toFixed(3));
  }

  let tx = -9999, ty = -9999, cx = -9999, cy = -9999, raf = 0;

  function frame() {
    raf = 0;
    const k = reduceMq.matches ? 1 : 0.3;
    cx += (tx - cx) * k; cy += (ty - cy) * k;
    if (Math.abs(tx - cx) < 0.4 && Math.abs(ty - cy) < 0.4) { cx = tx; cy = ty; }
    L.x = cx; L.y = cy;

    halo.style.transform = 'translate3d(' + (cx - HALO / 2).toFixed(1) + 'px,' + (cy - HALO / 2).toFixed(1) + 'px,0)';
    halo.style.opacity = L.on ? '1' : '0';

    visible.forEach(el => {
      if (!L.on) { setLight(el, 0, 0, 0); return; }
      const r = el.getBoundingClientRect();
      const dx = Math.max(r.left - cx, 0, cx - r.right);
      const dy = Math.max(r.top - cy, 0, cy - r.bottom);
      let p = 1 - Math.hypot(dx, dy) / RADIUS;
      p = p <= 0 ? 0 : p * p * (3 - 2 * p);          // плавное затухание
      setLight(el, cx - r.left, cy - r.top, Math.round(p * 200) / 200);
    });

    if (L.on && (cx !== tx || cy !== ty)) raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }

  addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    tx = e.clientX; ty = e.clientY;
    if (!L.on) { L.on = true; cx = tx; cy = ty; }
    kick();
  }, { passive: true });
  // Прокрутка без движения мыши тоже меняет расстояние до объектов
  addEventListener('scroll', () => { if (L.on) kick(); }, { passive: true });
  document.addEventListener('mouseout', e => { if (!e.relatedTarget) { L.on = false; kick(); } });
  addEventListener('blur', () => { L.on = false; kick(); });

  // Новые элементы (галерея, архив, хронология рисуются скриптом)
  let timer = 0;
  new MutationObserver(list => {
    // пересканируем только если добавились элементы, подходящие под селектор
    if (!list.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && (n.matches(SELECTOR) || n.querySelector(SELECTOR))))) return;
    clearTimeout(timer); timer = setTimeout(scan, 150);
  }).observe(document.body, { childList: true, subtree: true });
  scan();
})();
