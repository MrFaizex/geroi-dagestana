(() => {
  'use strict';
  const $ = s => document.querySelector(s), status = $('#adminStatus');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  if (!window.dagSupabaseReady()) {
    status.textContent = 'Сначала заполни URL и publishable/anon key в supabase-config.js, затем выполни SQL из supabase/migrations.';
    $('#loginForm').querySelector('button').disabled = true; return;
  }
  const db = window.dagCreateSupabase();
  let channel = null, tab = 'pending', rows = [];
  const TABS = { pending: 'Заявки', approved: 'Опубликованные', rejected: 'Отклонённые' };

  async function isAdmin() {
    const { data: { user } } = await db.auth.getUser(); if (!user) return false;
    const { data, error } = await db.rpc('is_site_admin'); return !error && data === true;
  }
  async function load() {
    if (!(await isAdmin())) { status.textContent = 'У этой учётной записи нет прав администратора.'; $('#queuePanel').hidden = true; return; }
    $('#queuePanel').hidden = false; $('#logoutBtn').hidden = false; $('#loginForm').hidden = true;
    const { data, error } = await db.from('biography_submissions').select('*').order('created_at', { ascending: false });
    if (error) { status.textContent = 'Ошибка загрузки: ' + error.message; return; }
    rows = data || []; status.textContent = 'Вход выполнен. Список обновляется автоматически.'; render();
    if (!channel) channel = db.channel('admin-submissions').on('postgres_changes', { event: '*', schema: 'public', table: 'biography_submissions' }, load).subscribe();
  }
  function render() {
    const counts = Object.fromEntries(Object.keys(TABS).map(k => [k, rows.filter(r => r.status === k).length]));
    $('#adminTabs').innerHTML = Object.entries(TABS).map(([k, v]) => `<button type="button" class="year-chip ${tab === k ? 'active' : ''}" data-tab="${k}">${v} · ${counts[k]}</button>`).join('');
    const list = rows.filter(r => r.status === tab);
    const photo = x => x.photo_path ? `<p><img src="${db.storage.from('biography-photos').getPublicUrl(x.photo_path).data.publicUrl}" alt="Фото к заявке" loading="lazy"></p>` : '';
    const meta = x => `<small>${esc(x.region)} · ${esc(x.place)}${x.nation ? ' · ' + esc(x.nation) : ''} · ${new Date(x.created_at).toLocaleString('ru-RU')}</small>`;
    $('#adminQueue').innerHTML = list.length ? list.map(x => `<article class="admin-item" data-id="${x.id}"><h3>${esc(x.name)}</h3>${meta(x)}${x.feat ? `<p><b>Подвиг:</b> ${esc(x.feat)}</p>` : ''}<p>${esc(x.bio)}</p>
      ${x.source_url ? `<a href="${esc(x.source_url)}" target="_blank" rel="noopener noreferrer">Проверить источник ↗</a>` : ''}${photo(x)}
      <div class="admin-actions">
        ${tab === 'pending' ? `<input aria-label="Широта" placeholder="Широта" type="number" step="any" class="lat"><input aria-label="Долгота" placeholder="Долгота" type="number" step="any" class="lon"><button class="btn primary" data-action="approved">Одобрить</button><button class="btn ghost" data-action="rejected">Отклонить</button>` : ''}
        ${tab === 'approved' ? `<input aria-label="Широта" placeholder="Широта" type="number" step="any" class="lat" value="${x.latitude ?? ''}"><input aria-label="Долгота" placeholder="Долгота" type="number" step="any" class="lon" value="${x.longitude ?? ''}"><button class="btn ghost" data-action="coords">Сохранить точку</button><button class="btn ghost" data-action="pending">Снять с публикации</button>` : ''}
        ${tab === 'rejected' ? '<button class="btn ghost" data-action="pending">Вернуть в очередь</button>' : ''}
        <button class="btn danger" data-delete>Удалить навсегда</button>
      </div></article>`).join('') : `<p class="admin-note">${tab === 'pending' ? 'Новых заявок нет.' : tab === 'approved' ? 'Опубликованных историй пока нет.' : 'Отклонённых заявок нет.'}</p>`;
  }

  $('#adminTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; render(); } });

  $('#adminQueue').addEventListener('click', async e => {
    const card = e.target.closest('[data-id]'); if (!card) return;
    const id = card.dataset.id, row = rows.find(r => String(r.id) === id);

    // Удаление: двухшаговое подтверждение, затем запись и фото удаляются
    const del = e.target.closest('[data-delete]');
    if (del) {
      if (!del.dataset.sure) {
        del.dataset.sure = '1'; del.textContent = 'Точно удалить? Нажми ещё раз'; del.classList.add('armed');
        setTimeout(() => { if (del.isConnected) { del.dataset.sure = ''; del.textContent = 'Удалить навсегда'; del.classList.remove('armed'); } }, 5000); return;
      }
      del.disabled = true; status.textContent = 'Удаляем…';
      const { error } = await db.from('biography_submissions').delete().eq('id', id);
      if (error) { status.textContent = 'Не удалось удалить: ' + error.message; del.disabled = false; return; }
      if (row && row.photo_path) await db.storage.from('biography-photos').remove([row.photo_path]);   // фото удаляем после записи
      status.textContent = 'История удалена навсегда.'; rows = rows.filter(r => String(r.id) !== id); render(); return;
    }

    const b = e.target.closest('[data-action]'); if (!b) return;
    const action = b.dataset.action, patch = {};
    const lat = card.querySelector('.lat')?.value, lon = card.querySelector('.lon')?.value;
    if (action === 'approved' || action === 'coords') {
      if ((lat && !lon) || (!lat && lon)) { status.textContent = 'Заполни обе координаты или оставь оба поля пустыми.'; return; }
      patch.latitude = lat ? Number(lat) : null; patch.longitude = lat ? Number(lon) : null;
    }
    if (action !== 'coords') { patch.status = action; patch.reviewed_at = new Date().toISOString(); const { data: { user } } = await db.auth.getUser(); patch.reviewed_by = user?.id || null; }
    const { error } = await db.from('biography_submissions').update(patch).eq('id', id);
    status.textContent = error ? 'Ошибка: ' + error.message : (action === 'coords' ? 'Точка на карте сохранена.' : 'Статус обновлён.');
    if (!error) await load();
  });

  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault(); const f = new FormData(e.currentTarget); status.textContent = 'Проверяем учётную запись…';
    const { error } = await db.auth.signInWithPassword({ email: f.get('email'), password: f.get('password') });
    if (error) { status.textContent = 'Не удалось войти: ' + error.message; return; } await load();
  });
  $('#logoutBtn').addEventListener('click', async () => { await db.auth.signOut(); location.reload(); });
  db.auth.getSession().then(({ data }) => data.session ? load() : null);
})();
