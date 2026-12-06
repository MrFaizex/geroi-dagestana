(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const form = $('#submissionForm'), status = $('#formStatus');
  const ready = !!(window.dagSupabaseReady && window.dagSupabaseReady());
  const db = ready ? window.dagCreateSupabase() : null;
  let stories = [], nation = 'all', seen = null;

  { const m = navigator.deviceMemory || 8, c = navigator.hardwareConcurrency || 8; if (m <= 4 || c <= 4 || (navigator.connection && navigator.connection.saveData)) document.documentElement.classList.add('lite'); }
  /* ---------- оболочка страницы ---------- */
  document.documentElement.dataset.theme = localStorage.getItem('dag_theme') || 'dark';
  document.documentElement.dataset.palette = (() => { try { return JSON.parse(localStorage.getItem('dag_palette')) || 'classic'; } catch { return 'classic'; } })();
  $('#themeBtn')?.addEventListener('click', () => { const light = document.documentElement.dataset.theme !== 'light'; document.documentElement.dataset.theme = light ? 'light' : 'dark'; localStorage.setItem('dag_theme', light ? 'light' : 'dark'); });
  $('#menuBtn')?.addEventListener('click', () => $('#navlinks')?.classList.toggle('show'));
  function toast(t) { const el = $('#toast'); if (!el) return; el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 3600); }

  // подсказки регионов в форме
  if (window.DAG_REGIONS) $('#regionList').innerHTML = DAG_REGIONS.list.map(r => `<option value="${esc(r.name)}"></option>`).join('');

  // подсветка раздела в нижней навигации
  (() => {
    const links = [...document.querySelectorAll('.dock a[href^="#"]')], map = new Map(links.map(a => [a.getAttribute('href').slice(1), a]));
    if (!links.length || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; links.forEach(l => l.classList.remove('active')); const a = map.get(e.target.id); if (a) { a.classList.add('active'); const d = a.parentElement; d.scrollTo({ left: a.offsetLeft - d.clientWidth / 2 + a.clientWidth / 2, behavior: 'smooth' }); } }), { rootMargin: '-45% 0px -50% 0px' });
    map.forEach((_, id) => { const el = document.getElementById(id); if (el) io.observe(el); });
  })();

  // плавное появление блоков
  const reveal = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); reveal.unobserve(e.target); } }), { threshold: .12 });
  const watch = root => (root || document).querySelectorAll('.step-card,.faq-item,.story-card,.cstat').forEach(el => { if (!el.dataset.w) { el.dataset.w = 1; el.classList.add('rv'); reveal.observe(el); } });

  /* ---------- карта ---------- */
  const mountMap = () => {
    if (!(window.DagMap && window.DAG_REGIONS && $('#russiaSvg'))) return;
    DagMap.mount({
      svg: $('#russiaSvg'), stage: $('#mapStage'), drawer: $('#mapDrawer'), tip: $('#mapTip'), status: $('#mapStatus'),
      label: $('#mapSelectedRegion'), select: $('#mapRegionSelect'), btnAll: $('#mapShowRussia'), counter: $('#mapCommunityCount'), live: $('#mapLive'),
      heroes: [], projectPlaces: [], onNew: list => toast('Новая история на карте: ' + list[0].name)
    });
  };
  if ('IntersectionObserver' in window && $('#cmap')) { const mio = new IntersectionObserver(es => { if (es[0].isIntersecting) { mio.disconnect(); mountMap(); } }, { rootMargin: '900px 0px' }); mio.observe($('#cmap')); } else mountMap();

  /* ---------- лента историй ---------- */
  function stats() {
    const regions = new Set(), nations = new Set();
    stories.forEach(s => { const r = window.DAG_REGIONS && DAG_REGIONS.byName(s.region); regions.add(r ? r.id : s.region); if (s.nation) nations.add(s.nation.trim().toLowerCase()); });
    const set = (id, n) => { const el = $(id); if (el) el.textContent = n; };
    set('#cStories', stories.length); set('#cRegions', regions.size); set('#cNations', nations.size);
  }
  function chips() {
    const counts = new Map(); stories.forEach(s => { if (s.nation) { const k = s.nation.trim(); counts.set(k, (counts.get(k) || 0) + 1); } });
    const list = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'));
    $('#nationChips').innerHTML = `<button type="button" class="year-chip ${nation === 'all' ? 'active' : ''}" data-n="all">Все истории · ${stories.length}</button>` + list.map(([n, c]) => `<button type="button" class="year-chip ${nation === n ? 'active' : ''}" data-n="${esc(n)}">${esc(n)} · ${c}</button>`).join('');
  }
  $('#nationChips')?.addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (!b) return; nation = b.dataset.n; chips(); feed(); });
  function photoUrl(x) { return x.photo_path && db ? db.storage.from('biography-photos').getPublicUrl(x.photo_path).data.publicUrl : ''; }
  function feed() {
    const list = stories.filter(s => nation === 'all' || (s.nation || '').trim() === nation);
    if (!list.length) { $('#approvedList').innerHTML = `<p class="muted">${stories.length ? 'Для этого фильтра историй пока нет.' : (ready ? 'Пока нет опубликованных историй. Предложи первую!' : 'Публикации будут доступны после подключения общей базы данных.')}</p>`; return; }
    $('#approvedList').innerHTML = list.map(x => {
      const ph = photoUrl(x), isNew = x.__new;
      return `<article class="story-card${isNew ? ' is-new' : ''}" id="story-${esc(x.id)}">${ph ? `<img src="${esc(ph)}" alt="Фото: ${esc(x.name)}" loading="lazy" decoding="async">` : `<div class="story-ph" aria-hidden="true">${esc((x.name || '?')[0])}</div>`}
        <div class="story-body"><div class="story-tags">${x.nation ? `<span class="tag">${esc(x.nation)}</span>` : ''}${isNew ? '<span class="tag tag-new">новое</span>' : ''}</div>
        <h3>${esc(x.name)}</h3><p class="story-where">${esc(x.region)} · ${esc(x.place)}</p>
        ${x.feat ? `<p class="story-feat"><b>Подвиг.</b> ${esc(x.feat)}</p>` : ''}
        <details class="story-more"><summary>Биография</summary><p>${esc(x.bio)}</p></details>
        ${x.source_url ? `<a class="story-src" href="${esc(x.source_url)}" target="_blank" rel="noopener noreferrer">Источник ↗</a>` : ''}</div></article>`;
    }).join('');
    watch($('#approvedList'));
  }
  async function loadApproved(live) {
    if (!db) { feed(); chips(); stats(); return; }
    let res = await db.from('biography_submissions').select('id,name,region,place,bio,source_url,photo_path,nation,feat,created_at').eq('status', 'approved').order('created_at', { ascending: false });
    if (res.error) res = await db.from('biography_submissions').select('id,name,region,place,bio,source_url,photo_path,created_at').eq('status', 'approved').order('created_at', { ascending: false });   // без миграции 002
    if (res.error) { $('#approvedList').innerHTML = '<p class="muted">Не удалось загрузить истории: ' + esc(res.error.message) + '</p>'; return; }
    const fresh = seen ? res.data.filter(x => !seen.has(x.id)) : [];
    stories = res.data; seen = new Set(stories.map(x => x.id));
    if (live) fresh.forEach(f => { const s = stories.find(x => x.id === f.id); if (s) s.__new = true; });
    stats(); chips(); feed();
    if (live && fresh.length) toast('Опубликована новая история: ' + fresh[0].name);
  }

  /* ---------- форма ---------- */
  if (!db) {
    status.textContent = 'База данных ещё не подключена. Администратору нужно заполнить supabase-config.js и выполнить SQL-миграции.';
    form.querySelector('button[type="submit"]').disabled = true;
  } else {
    form.addEventListener('submit', async e => {
      e.preventDefault(); const button = form.querySelector('button[type="submit"]'); button.disabled = true; status.textContent = 'Отправляем заявку…';
      let photo_path = null;
      try {
        const f = new FormData(form), file = f.get('photoFile');
        if (file && file.size) {
          if (file.size > 5 * 1024 * 1024) throw new Error('Фотография должна быть не больше 5 МБ.');
          if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Поддерживаются JPG, PNG и WebP.');
          const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
          photo_path = `submissions/${crypto.randomUUID()}.${ext}`;
          const up = await db.storage.from('biography-photos').upload(photo_path, file, { contentType: file.type, upsert: false }); if (up.error) throw up.error;
        }
        const base = { name: String(f.get('name')).trim(), region: String(f.get('region')).trim(), place: String(f.get('place')).trim(), bio: String(f.get('bio')).trim(), source_url: String(f.get('source') || '').trim() || null, photo_path, status: 'pending' };
        const extra = { nation: String(f.get('nation') || '').trim() || null, feat: String(f.get('feat') || '').trim() || null };
        let { error } = await db.from('biography_submissions').insert({ ...base, ...extra });
        if (error && /column|schema cache/i.test(error.message || '')) ({ error } = await db.from('biography_submissions').insert(base));   // миграция 002 ещё не выполнена
        if (error) { if (photo_path) await db.storage.from('biography-photos').remove([photo_path]); throw error; }
        form.reset(); status.textContent = 'Заявка отправлена! Она появится на сайте после проверки администратором.';
      } catch (err) { status.textContent = 'Не удалось отправить заявку: ' + (err.message || 'неизвестная ошибка'); }
      finally { button.disabled = false; }
    });
    db.channel('approved-biographies').on('postgres_changes', { event: '*', schema: 'public', table: 'biography_submissions' }, () => loadApproved(true)).subscribe();
  }
  loadApproved(false); watch();
})();
