/* Карта субъектов РФ (SVG, проекция Альберса), без Leaflet и подложек.
   — контуры берутся из цепочки источников и сопоставляются со справочником из 89 субъектов (regions.js);
   — клик по региону: плавное приближение, затемнение фона, список городов и героев;
   — точки историй из «Героев Межнациональной России» приходят из Supabase в реальном времени. */
(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* Источники контуров по порядку. Лучший вариант — собственный файл data/regions.geo.json (см. README). */
  const SOURCES = [
    { id: 'local', url: './data/regions.geo.json', min: 80 },
    { id: 'osm2021', url: 'https://cdn.jsdelivr.net/gh/imsha/russia_geojson_regions_2021@main/ru.json', min: 80 },
    { id: 'gb2017', url: 'https://media.githubusercontent.com/media/wmgeolab/geoBoundaries/9469f09592ced973a3448cf66b6100b741b64c0d/releaseData/gbOpen/RUS/ADM1/geoBoundaries-RUS-ADM1_simplified.geojson', min: 60 }
  ];
  /* Четыре региона, которых нет в наборах до 2022 года. Границы берутся из OpenStreetMap (отношения). */
  const NEW_RELATIONS = { 71973: 'Донецкая Народная Республика', 71971: 'Луганская Народная Республика', 71980: 'Запорожская область', 71022: 'Херсонская область' };
  const NOMINATIM = 'https://nominatim.openstreetmap.org/lookup?osm_ids=R71973,R71971,R71980,R71022&format=geojson&polygon_geojson=1&polygon_threshold=0.02&accept-language=ru';
  const CACHE_KEY = 'dag_new_regions_v1', CACHE_DAYS = 30;

  /* Проекция Альберса (равновеликая коническая), параллели 52° и 64°, центральный меридиан 100° в. д. */
  const D2R = Math.PI / 180, P1 = 52 * D2R, P2 = 64 * D2R, P0 = 50 * D2R, L0 = 100, SC = 1000;
  const N = (Math.sin(P1) + Math.sin(P2)) / 2, CC = Math.cos(P1) ** 2 + 2 * N * Math.sin(P1), R0 = Math.sqrt(CC - 2 * N * Math.sin(P0)) / N;
  function project(lon, lat) {
    if (lon < 0) lon += 360;                                   // Чукотка за линией перемены дат
    const rho = Math.sqrt(CC - 2 * N * Math.sin(lat * D2R)) / N, th = N * (lon - L0) * D2R;
    return [SC * rho * Math.sin(th), -SC * (R0 - rho * Math.cos(th))];
  }

  async function fetchJSON(url, ms = 30000) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
    try { const r = await fetch(url, { signal: ctl.signal, cache: 'force-cache' }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
    finally { clearTimeout(t); }
  }

  async function loadBase(status) {
    for (const s of SOURCES) {
      try {
        status('Загружаем границы субъектов РФ…');
        const data = await fetchJSON(s.url);
        const f = data && data.features;
        if (Array.isArray(f) && f.length >= s.min) return { features: f, source: s.id };
      } catch (e) { /* пробуем следующий источник */ }
    }
    return null;
  }

  async function loadNewRegions() {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (c && Date.now() - c.t < CACHE_DAYS * 864e5 && c.f && c.f.length) return c.f;
    } catch (e) { /* нет кэша */ }
    const data = await fetchJSON(NOMINATIM, 40000);
    const feats = (data.features || []).map(f => {
      const id = f.properties && (f.properties.osm_id || (f.properties.extratags && f.properties.extratags.osm_id));
      const name = NEW_RELATIONS[id] || (f.properties && (f.properties.name || f.properties.display_name));
      return { type: 'Feature', properties: { name }, geometry: f.geometry };
    }).filter(f => f.geometry);
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), f: feats })); } catch (e) { /* квота */ }
    return feats;
  }

  /* ---- геометрия ---- */
  function ringPath(ring, bb, tol) {
    let d = '', px = 1e9, py = 1e9, first = true;
    for (let i = 0; i < ring.length; i++) {
      const [x, y] = project(ring[i][0], ring[i][1]);
      if (x < bb[0]) bb[0] = x; if (y < bb[1]) bb[1] = y; if (x > bb[2]) bb[2] = x; if (y > bb[3]) bb[3] = y;
      if (!first && Math.abs(x - px) + Math.abs(y - py) < tol && i !== ring.length - 1) continue;   // упрощение по размеру региона
      d += (first ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1); px = x; py = y; first = false;
    }
    return d + 'Z';
  }
  function geomPath(g, bb, tol) {
    if (!g) return '';
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    return polys.map(p => p.map(r => ringPath(r, bb, tol)).join('')).join('');
  }
  /* Допуск упрощения зависит от размера региона: большие регионы не нуждаются в тысячах точек на пиксель. */
  function tolFor(g) {
    if (!g) return 0.6;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p of polys) { const r = p[0]; const step = Math.max(1, r.length >> 6); for (let i = 0; i < r.length; i += step) { const [x, y] = project(r[i][0], r[i][1]); if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; } }
    return Math.max(0.5, Math.hypot(x1 - x0, y1 - y0) / 650);
  }
  function geomRings(g) {            // внешние контуры (прореженные, Float32Array) — для определения региона по точке
    if (!g) return [];
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    return polys.map(p => { const r = p[0], st = r.length > 600 ? 6 : r.length > 150 ? 3 : 1, out = new Float32Array(Math.ceil(r.length / st) * 2); let k = 0;
      for (let i = 0; i < r.length; i += st) { out[k++] = r[i][0] < 0 ? r[i][0] + 360 : r[i][0]; out[k++] = r[i][1]; } return out.subarray(0, k); });
  }
  function inRing(pt, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const xi = ring[i], yi = ring[i + 1], xj = ring[j], yj = ring[j + 1];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  function mount(o) {
    const svg = o.svg, stage = o.stage, drawer = o.drawer, tip = o.tip;
    const R = window.DAG_REGIONS;
    const state = { regions: new Map(), other: [], view: null, selected: null, pins: [], community: [], raf: 0, ready: false, lastIds: null };
    const status = msg => { if (o.status) o.status.textContent = msg; };
    const gReg = document.createElementNS(NS, 'g'), gPin = document.createElementNS(NS, 'g');
    gReg.setAttribute('class', 'map-regions'); gPin.setAttribute('class', 'map-pins');
    svg.append(gReg, gPin);

    /* ---- данные для списков ---- */
    function projectItems() {            // герои проекта, сгруппированные по населённым пунктам
      const out = [];
      (o.heroes || []).forEach(h => {
        const reg = R.byName(h.region || 'Республика Дагестан');
        if (reg) out.push({ kind: 'project', regionId: reg.id, place: h.town || '', rayon: h.rayon || '', id: h.id, name: h.name, fallen: !!h.fallen, years: h.years || '' });
      });
      return out;
    }
    function communityItems() {
      return state.community.map(c => {
        let reg = R.byName(c.region);
        if (!reg && c.latitude != null) reg = regionByPoint(c.longitude, c.latitude);
        return { kind: 'community', regionId: reg ? reg.id : null, place: c.place || '', rayon: '', id: c.id, name: c.name, nation: c.nation || '', feat: c.feat || '' };
      });
    }
    function regionByPoint(lon, lat) {
      if (lon < 0) lon += 360;
      for (const r of state.regions.values()) for (const ring of r.rings) if (inRing([lon, lat], ring)) return r.reg;
      return null;
    }
    const allItems = () => [...projectItems(), ...communityItems()].filter(i => i.regionId);

    /* ---- построение карты ---- */
    function addRegion(reg, name, geom) {
      let r = state.regions.get(reg ? reg.id : 'x:' + name);
      if (!r) {
        r = { id: reg ? reg.id : 'x:' + name, reg, name: reg ? reg.name : name, d: '', bb: [1e9, 1e9, -1e9, -1e9], rings: [], el: null };
        state.regions.set(r.id, r);
      }
      r.d += geomPath(geom, r.bb, tolFor(geom)); geomRings(geom).forEach(x => r.rings.push(x)); geom = null;
    }

    function draw() {
      gReg.textContent = '';
      for (const r of state.regions.values()) {
        const p = document.createElementNS(NS, 'path');
        p.setAttribute('d', r.d); p.setAttribute('fill-rule', 'evenodd');
        p.setAttribute('class', 'reg' + (r.reg ? '' : ' reg-other')); p.dataset.rid = r.id;
        r.el = p; gReg.appendChild(p);
      }
      refreshMarks();
    }

    function refreshMarks() {            // подсветка регионов, где есть герои/истории
      const counts = new Map();
      allItems().forEach(i => counts.set(i.regionId, (counts.get(i.regionId) || 0) + 1));
      state.counts = counts;
      for (const r of state.regions.values()) if (r.el) r.el.classList.toggle('has-data', counts.has(r.id));
      if (o.select) fillSelect();
      renderPins();
    }

    function renderPins() {
      gPin.textContent = '';
      const newIds = new Set();
      const add = (lon, lat, cls, label, id) => {
        const [x, y] = project(lon, lat);
        const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'pin ' + cls); g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
        const ring = document.createElementNS(NS, 'circle'), dot = document.createElementNS(NS, 'circle');
        ring.setAttribute('class', 'pin-ring'); dot.setAttribute('class', 'pin-dot');
        const t = document.createElementNS(NS, 'title'); t.textContent = label;
        g.append(ring, dot, t); g.dataset.pid = id; gPin.appendChild(g);
        if (state.lastIds && !state.lastIds.has(id) && cls.includes('community')) g.classList.add('pin-new');
        newIds.add(id);
      };
      (o.projectPlaces || []).forEach(p => add(p.lng, p.lat, 'pin-project', p.place, 'p:' + p.place));
      state.community.filter(c => c.latitude != null && c.longitude != null).forEach(c => add(c.longitude, c.latitude, 'pin-community', `${c.name} — ${c.place || c.region}`, 'c:' + c.id));
      state.lastIds = newIds; updatePinSize();
    }
    function updatePinSize() {
      if (!state.view) return;
      const k = state.view[2] / (stage.clientWidth || 800);
      svg.style.setProperty('--pin', (5.5 * k).toFixed(2));
      svg.style.setProperty('--pin-ring', (14 * k).toFixed(2));
      svg.style.setProperty('--hair', (1 * k).toFixed(3));
    }

    /* ---- камера ---- */
    function fitBox(bb, pad = 0.12, side = 0) {      // side — доля ширины, занятая панелью справа
      const SW = stage.clientWidth || 800, SH = stage.clientHeight || 500, aspect = SW / SH;
      let w = (bb[2] - bb[0]) * (1 + pad * 2), h = (bb[3] - bb[1]) * (1 + pad * 2);
      w = w / (1 - side);                                  // регион должен поместиться в свободную часть
      if (w / h < aspect) w = h * aspect; else h = w / aspect;
      const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
      return [cx - w * (1 - side) / 2, cy - h / 2, w, h];
    }
    const drawerFrac = () => (state.selected && SW_OK() ? Math.min(380, stage.clientWidth * 0.46) / stage.clientWidth : 0);
    const SW_OK = () => (stage.clientWidth || 0) > 760;       // на узких экранах панель выезжает снизу
    function setView(v) { state.view = v; svg.setAttribute('viewBox', v.map(n => n.toFixed(1)).join(' ')); updatePinSize(); }
    function animateTo(target, ms = 800) {
      cancelAnimationFrame(state.raf);
      const from = state.view || target;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches || !state.view) { setView(target); return; }
      const t0 = performance.now(), ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const step = now => {
        const k = Math.min(1, (now - t0) / ms), e = ease(k);
        setView(from.map((f, i) => f + (target[i] - f) * e));
        if (k < 1) state.raf = requestAnimationFrame(step);
      };
      state.raf = requestAnimationFrame(step);
    }
    function allBox() {
      const bb = [1e9, 1e9, -1e9, -1e9];
      for (const r of state.regions.values()) { if (r.bb[0] < bb[0]) bb[0] = r.bb[0]; if (r.bb[1] < bb[1]) bb[1] = r.bb[1]; if (r.bb[2] > bb[2]) bb[2] = r.bb[2]; if (r.bb[3] > bb[3]) bb[3] = r.bb[3]; }
      return bb;
    }

    /* ---- выбор региона ---- */
    function showAll() {
      state.selected = null; stage.classList.remove('is-zoomed');
      gReg.querySelectorAll('.reg').forEach(p => p.classList.remove('selected', 'dim'));
      drawer.hidden = true; drawer.classList.remove('open');
      if (o.label) o.label.textContent = 'Вся Россия';
      if (o.select) o.select.value = '';
      animateTo(fitBox(allBox(), 0.02), 700);
    }
    function selectRegion(id) {
      const r = state.regions.get(id); if (!r) return;
      state.selected = id; stage.classList.add('is-zoomed');
      gReg.querySelectorAll('.reg').forEach(p => { const me = p.dataset.rid === id; p.classList.toggle('selected', me); p.classList.toggle('dim', !me); });
      r.el.parentNode.appendChild(r.el);                          // выбранный регион поверх соседей
      if (o.label) o.label.textContent = r.name;
      if (o.select) o.select.value = id;
      const big = 0.18;
      animateTo(fitBox(r.bb, big, drawerFrac()), 850);
      renderDrawer(r);
      if (o.onSelect) o.onSelect(r.name);
    }

    function renderDrawer(r) {
      const items = allItems().filter(i => i.regionId === r.id);
      const byPlace = new Map();
      items.forEach(i => { const k = i.place || 'Населённый пункт не указан'; if (!byPlace.has(k)) byPlace.set(k, []); byPlace.get(k).push(i); });
      const named = [...byPlace.keys()].filter(k => k !== 'Населённый пункт не указан').length;
      const places = [...byPlace.entries()].sort((a, b) => (a[0].startsWith('Населённый пункт не') - b[0].startsWith('Населённый пункт не')) || a[0].localeCompare(b[0], 'ru'));
      const heroLine = i => i.kind === 'project'
        ? `<li><a href="#gallery" data-hero="${esc(i.id)}">${esc(i.name)}</a>${i.fallen ? '<span class="mini-fallen">посмертно</span>' : ''}${i.years ? `<small>${esc(i.years)}</small>` : ''}</li>`
        : `<li><a href="community.html#story-${esc(i.id)}">${esc(i.name)}</a><span class="mini-comm">история сообщества</span>${i.nation ? `<small>${esc(i.nation)}</small>` : ''}</li>`;
      drawer.innerHTML = `<div class="drawer-head"><div><span class="eyebrow">${esc(r.reg ? 'СУБЪЕКТ РФ' : 'ОБЪЕКТ КАРТЫ')}</span><h3>${esc(r.name)}</h3><p>${items.length ? `${items.length} ${plural(items.length, 'герой', 'героя', 'героев')} · ${named} ${plural(named, 'населённый пункт', 'населённых пункта', 'населённых пунктов')}` : 'Пока нет героев в коллекции'}</p></div><button class="drawer-close" type="button" aria-label="Закрыть список">×</button></div>
        <div class="drawer-body">${places.length ? places.map(([place, list]) => `<section class="drawer-place"><h4>${esc(place)}${list[0].rayon ? `<small>${esc(list[0].rayon)}</small>` : ''}</h4><ul>${list.map(heroLine).join('')}</ul></section>`).join('')
          : `<p class="drawer-empty">Из этого региона в проекте пока нет героев. Знаешь историю земляка? <a href="community.html">Предложи её</a>, и точка появится на карте после проверки.</p>`}</div>`;
      drawer.hidden = false; requestAnimationFrame(() => drawer.classList.add('open'));
      drawer.querySelector('.drawer-close').onclick = showAll;
      drawer.querySelectorAll('[data-hero]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); o.openHero && o.openHero(a.dataset.hero); }));
    }
    const plural = (n, a, b, c) => { const m = n % 10, k = n % 100; return m === 1 && k !== 11 ? a : (m >= 2 && m <= 4 && (k < 12 || k > 14)) ? b : c; };

    function fillSelect() {
      const sel = o.select, cur = sel.value;
      const opts = [...state.regions.values()].filter(r => r.reg).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
      sel.innerHTML = '<option value="">Вся Россия</option>' + opts.map(r => `<option value="${r.id}">${esc(r.name)}${state.counts.get(r.id) ? ' · ' + state.counts.get(r.id) : ''}</option>`).join('');
      sel.value = cur;
    }

    /* ---- события ---- */
    gReg.addEventListener('click', e => { const p = e.target.closest('.reg'); if (p) { state.selected === p.dataset.rid ? showAll() : selectRegion(p.dataset.rid); } });
    gReg.addEventListener('pointermove', e => {
      const p = e.target.closest('.reg'); if (!p || e.pointerType === 'touch') { tip.hidden = true; return; }
      const r = state.regions.get(p.dataset.rid), c = state.counts && state.counts.get(r.id);
      const rect = stage.getBoundingClientRect();
      tip.innerHTML = `<b>${esc(r.name)}</b>${c ? `<small>${c} ${plural(c, 'герой', 'героя', 'героев')}</small>` : ''}`;
      tip.style.transform = `translate(${Math.min(e.clientX - rect.left + 14, rect.width - 190)}px,${Math.max(e.clientY - rect.top - 8, 6)}px)`; tip.hidden = false;
    });
    gReg.addEventListener('pointerleave', () => { tip.hidden = true; });
    o.btnAll && o.btnAll.addEventListener('click', showAll);
    o.btnFocus && o.btnFocus.addEventListener('click', () => { const r = R.byName('Республика Дагестан'); if (r && state.regions.has(r.id)) selectRegion(r.id); });
    o.select && o.select.addEventListener('change', () => o.select.value ? selectRegion(o.select.value) : showAll());
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && state.selected) showAll(); });
    new ResizeObserver(() => { if (!state.ready) return; const r = state.selected && state.regions.get(state.selected); setView(r ? fitBox(r.bb, 0.18, drawerFrac()) : fitBox(allBox(), 0.02)); }).observe(stage);

    /* ---- сообщество в реальном времени ---- */
    async function loadCommunity(live) {
      if (!window.dagSupabaseReady || !window.dagSupabaseReady()) { o.live && o.live.classList.add('off'); return; }
      try {
        const db = window.dagCreateSupabase();
        let res = await db.from('biography_submissions').select('id,name,region,place,latitude,longitude,nation,feat').eq('status', 'approved');
        if (res.error) res = await db.from('biography_submissions').select('id,name,region,place,latitude,longitude').eq('status', 'approved');   // база без миграции 002
        if (res.error) throw res.error;
        const before = new Set(state.community.map(c => c.id));
        state.community = res.data || [];
        const fresh = state.community.filter(c => !before.has(c.id));
        refreshMarks();
        if (o.counter) o.counter.textContent = state.community.length;
        if (state.selected) renderDrawer(state.regions.get(state.selected));
        if (live && fresh.length && o.onNew) o.onNew(fresh);
        return db;
      } catch (err) { console.warn('Карта: истории сообщества недоступны —', err.message || err); o.live && o.live.classList.add('off'); }
    }
    async function subscribe() {
      const db = await loadCommunity(false); if (!db) return;
      db.channel('map-community').on('postgres_changes', { event: '*', schema: 'public', table: 'biography_submissions' }, () => loadCommunity(true))
        .subscribe(s => { if (o.live) o.live.classList.toggle('on', s === 'SUBSCRIBED'); });
    }

    /* ---- запуск ---- */
    async function start() {
      status('Загружаем границы субъектов РФ…');
      const base = await loadBase(status);
      if (!base) { status('Не удалось загрузить границы. Проверь интернет и обнови страницу. Карта не заменяется условным рисунком.'); return; }
      base.features.forEach(f => { const reg = R.match(f.properties); addRegion(reg, (f.properties && (f.properties.name || f.properties.shapeName || f.properties.NAME)) || 'Объект', f.geometry); });
      let missing = R.list.filter(r => !state.regions.has(r.id));
      const needNew = missing.filter(r => Object.values(NEW_RELATIONS).includes(r.name));
      if (needNew.length) {
        try {
          status('Добавляем регионы, отсутствующие в базовом наборе…');
          (await loadNewRegions()).forEach(f => { const reg = R.byName(f.properties.name); if (reg && !state.regions.has(reg.id)) addRegion(reg, reg.name, f.geometry); });
        } catch (e) { console.warn('Новые регионы недоступны:', e.message || e); }
      }
      missing = R.list.filter(r => !state.regions.has(r.id));
      draw(); setView(fitBox(allBox(), 0.02)); state.ready = true;
      const have = R.count - missing.length;
      status(missing.length ? `Показано ${have} из ${R.count} субъектов РФ. Не найдены в данных: ${missing.map(r => r.name).join(', ')}.` : `Показаны все ${R.count} субъектов РФ (состав на 2026 год). Нажми на регион, чтобы приблизить его.`);
      o.onReady && o.onReady({ have, total: R.count, missing: missing.map(r => r.name), source: base.source });
      subscribe();
    }
    start();
    return { selectRegion, showAll, state };
  }

  window.DagMap = { mount, project };
})();
