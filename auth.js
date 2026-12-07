/* Регистрация и вход (Supabase Auth). Окно оформлено как стеклянная карточка с синим свечением.
   После входа проверяется, является ли пользователь администратором (RPC is_site_admin()),
   и публикуется событие window «dag:auth» — на него реагирует коллекция тем. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ICON = {
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="#02081f" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15M13 5l7 7-7 7"/></svg>',
    apple: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16.4 12.6c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.15-2.8.85-3.5.85s-1.8-.8-3-.8c-1.5 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.35 1.2-.05 1.6-.75 3-.75s1.8.75 3 .7c1.25-.05 2-1.15 2.8-2.25.9-1.3 1.25-2.5 1.25-2.6-.05 0-2.4-.95-2.45-3.8zM14.1 5.7c.65-.8 1.1-1.9.95-3-.95.05-2.1.65-2.75 1.45-.6.7-1.15 1.85-1 2.9 1.05.1 2.1-.5 2.8-1.35z"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18.2 3h3.1l-6.8 7.7L22.5 21h-6.2l-4.9-6.4L5.8 21H2.7l7.3-8.3L2 3h6.3l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z"/></svg>'
  };
  const state = { mode: 'login', busy: false, user: null, isAdmin: false, overlay: null, lastFocus: null };

  const db = () => (window.dagSupabaseReady && window.dagSupabaseReady()) ? window.dagCreateSupabase() : null;
  const emit = () => window.dispatchEvent(new CustomEvent('dag:auth', { detail: { user: state.user, isAdmin: state.isAdmin } }));

  /* ---------- окно ---------- */
  function build() {
    if (state.overlay) return state.overlay;
    const o = document.createElement('div');
    o.className = 'auth-overlay'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-labelledby', 'authTitle');
    o.innerHTML = `<div class="auth-card"><button class="auth-close" type="button" aria-label="Закрыть">×</button>
      <h2 id="authTitle">С возвращением</h2><p class="sub" id="authSub">Войдите в свой аккаунт</p>
      <div class="auth-tabs" role="tablist"><button type="button" role="tab" data-mode="login" class="on">Вход</button><button type="button" role="tab" data-mode="signup">Регистрация</button></div>
      <div id="authOffline"></div>
      <form id="authForm" novalidate>
        <label class="auth-field" id="nameField" hidden><span>Имя</span><input name="name" autocomplete="name" maxlength="60" placeholder="Как к вам обращаться"></label>
        <label class="auth-field"><span>Эл. почта:</span><input name="email" type="email" autocomplete="email" required placeholder="name@example.com"></label>
        <label class="auth-field has-go"><span>Пароль:</span><input name="password" type="password" autocomplete="current-password" required minlength="8" placeholder="Не менее 8 символов"><button class="auth-go" type="submit" aria-label="Продолжить">${ICON.arrow}</button></label>
        <button class="auth-forgot" type="button" id="authForgot">Забыли пароль?</button>
      </form>
      <div class="auth-or">Или</div>
      <div class="auth-social"><button type="button" data-provider="apple" aria-label="Войти через Apple">${ICON.apple}</button><button type="button" data-provider="twitter" aria-label="Войти через X">${ICON.x}</button></div>
      <p class="auth-msg" id="authMsg" role="status" aria-live="polite"></p></div>`;
    document.body.appendChild(o); state.overlay = o;

    o.addEventListener('click', e => { if (e.target === o) close(); });
    $('.auth-close', o).onclick = close;
    o.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
    $('#authForm', o).addEventListener('submit', submit);
    $('#authForgot', o).onclick = forgot;
    o.querySelectorAll('[data-provider]').forEach(b => b.onclick = () => social(b.dataset.provider));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && o.classList.contains('open')) close(); });
    return o;
  }
  function msg(text, kind = '') { const m = $('#authMsg'); m.textContent = text || ''; m.className = 'auth-msg ' + kind; }
  function setMode(mode) {
    state.mode = mode; const o = state.overlay, signup = mode === 'signup', rec = mode === 'recovery';
    $('.auth-tabs', o).hidden = rec; $('.auth-or', o).hidden = rec; $('.auth-social', o).hidden = rec;
    $('[name=email]', o).closest('.auth-field').hidden = rec; $('[name=email]', o).required = !rec;
    o.querySelectorAll('[data-mode]').forEach(b => { b.classList.toggle('on', b.dataset.mode === mode); b.setAttribute('aria-selected', b.dataset.mode === mode); });
    $('#authTitle', o).textContent = rec ? 'Новый пароль' : signup ? 'Создайте аккаунт' : 'С возвращением';
    $('#authSub', o).textContent = rec ? 'Придумайте новый пароль для входа' : signup ? 'Регистрация занимает меньше минуты' : 'Войдите в свой аккаунт';
    $('#nameField', o).hidden = !signup; $('#authForgot', o).hidden = signup || rec;
    $('[name=password]', o).autocomplete = signup || rec ? 'new-password' : 'current-password';
    msg('');
  }
  function open(mode = 'login') {
    const o = build(); state.lastFocus = document.activeElement; setMode(mode);
    if (mode === 'recovery') { $('[name=password]', o).focus(); }
    $('#authOffline', o).innerHTML = db() ? '' : '<p class="auth-offline">Вход станет доступен после подключения Supabase: заполните <b>supabase-config.js</b> (см. инструкцию в README).</p>';
    document.body.classList.add('auth-open'); requestAnimationFrame(() => { o.classList.add('open'); $('[name=email]', o).focus(); });
  }
  function close() {
    const o = state.overlay; if (!o) return; o.classList.remove('open'); document.body.classList.remove('auth-open');
    if (state.lastFocus && state.lastFocus.focus) state.lastFocus.focus();
  }

  /* ---------- действия ---------- */
  const readableError = err => {
    const m = String(err && err.message || err || '');
    if (/Invalid login/i.test(m)) return 'Неверная почта или пароль.';
    if (/already registered|already been registered/i.test(m)) return 'Эта почта уже зарегистрирована. Войдите в аккаунт.';
    if (/Email not confirmed/i.test(m)) return 'Подтвердите почту: мы отправили письмо со ссылкой.';
    if (/rate limit|too many/i.test(m)) return 'Слишком много попыток. Подождите минуту.';
    if (/provider is not enabled|Unsupported provider/i.test(m)) return 'Этот способ входа не включён в настройках Supabase.';
    if (/Password should be/i.test(m)) return 'Пароль слишком простой: используйте не менее 8 символов.';
    return 'Не удалось выполнить действие: ' + m;
  };
  async function submit(e) {
    e.preventDefault(); if (state.busy) return;
    const client = db(); if (!client) { msg('Supabase не подключён.', 'err'); return; }
    const f = new FormData(e.target), email = String(f.get('email') || '').trim(), password = String(f.get('password') || ''), name = String(f.get('name') || '').trim();
    if (state.mode !== 'recovery' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg('Введите корректную почту.', 'err'); return; }
    if (password.length < 8) { msg('Пароль должен содержать не менее 8 символов.', 'err'); return; }
    state.busy = true; $('.auth-go').disabled = true; msg(state.mode === 'signup' ? 'Создаём аккаунт…' : 'Входим…');
    try {
      if (state.mode === 'recovery') {
        const { error } = await client.auth.updateUser({ password }); if (error) throw error;
        msg('Пароль изменён. Вы вошли в аккаунт.', 'ok'); setTimeout(() => { close(); setMode('login'); }, 1100);
      } else if (state.mode === 'signup') {
        const { data, error } = await client.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: location.origin + location.pathname } });
        if (error) throw error;
        if (data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) throw new Error('already registered');   // Supabase не выдаёт ошибку для занятой почты
        if (data && data.session) { msg('Готово! Вы вошли в аккаунт.', 'ok'); setTimeout(close, 900); }
        else msg('Почти готово: подтвердите почту по ссылке из письма, затем войдите.', 'ok');
      } else {
        const { error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw error; msg('Вы вошли в аккаунт.', 'ok'); setTimeout(close, 700);
      }
    } catch (err) { msg(readableError(err), 'err'); }
    finally { state.busy = false; $('.auth-go').disabled = false; }
  }
  async function forgot() {
    const client = db(); const email = String($('[name=email]').value || '').trim();
    if (!client) { msg('Supabase не подключён.', 'err'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg('Введите почту выше, и мы отправим ссылку для сброса.', 'err'); return; }
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    error ? msg(readableError(error), 'err') : msg('Ссылка для сброса пароля отправлена на почту.', 'ok');
  }
  async function social(provider) {
    const client = db(); if (!client) { msg('Supabase не подключён.', 'err'); return; }
    msg('Переходим к провайдеру…');
    const { error } = await client.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin + location.pathname } });
    if (error) msg(readableError(error), 'err');
  }
  async function logout() { const client = db(); if (client) await client.auth.signOut(); }

  /* ---------- кнопка аккаунта ---------- */
  function renderAccount() {
    const tools = $('.navtools'); if (!tools) return;
    let box = $('.acct', tools);
    if (!box) { box = document.createElement('div'); box.className = 'acct'; tools.insertBefore(box, tools.firstChild); }
    if (!state.user) {
      box.innerHTML = '<button class="btn primary nav-login" type="button" id="loginBtn">Войти</button>';
      $('#loginBtn', box).onclick = () => open('login'); return;
    }
    const nm = state.user.name || state.user.email.split('@')[0];
    box.innerHTML = `<button class="acct-btn" type="button" aria-haspopup="true" aria-expanded="false"><span class="av">${esc(nm[0].toUpperCase())}</span><span class="nm">${esc(nm)}</span></button>
      <div class="acct-menu" hidden><b>${esc(state.user.email)}</b>${state.isAdmin ? '<span class="acct-badge">Администратор</span>' : '<small>Аккаунт участника</small>'}${state.isAdmin ? '<a class="smallbtn" href="admin.html">Модерация заявок</a><a class="smallbtn" href="index.html#quiz">Выдать себе темы</a>' : ''}<button class="smallbtn" type="button" id="logoutBtn">Выйти</button></div>`;
    const btn = $('.acct-btn', box), menu = $('.acct-menu', box);
    btn.onclick = e => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute('aria-expanded', String(!menu.hidden)); };
    $('#logoutBtn', box).onclick = logout;
  }

  async function applySession(session) {
    const u = session && session.user;
    state.user = u ? { id: u.id, email: u.email || '', name: (u.user_metadata && u.user_metadata.name) || '' } : null;
    state.isAdmin = false;
    if (u) { try { const { data } = await db().rpc('is_site_admin'); state.isAdmin = data === true; } catch (e) { state.isAdmin = false; console.warn('Проверка прав администратора не удалась (выполнена ли миграция 001?):', e.message || e); } }
    renderAccount(); emit();
  }

  /* ---------- запуск ---------- */
  document.addEventListener('click', e => { const m = $('.acct-menu'); if (m && !e.target.closest('.acct')) m.hidden = true; });   // один обработчик на страницу
  renderAccount();
  const client = db();
  if (!client) { emit(); }                       // без Supabase: сообщаем «гость», чтобы темы применились
  else {
    client.auth.getSession().then(({ data }) => applySession(data && data.session)).catch(() => { emit(); });
    // Важно: внутри колбэка нельзя ждать другие запросы Supabase (взаимоблокировка), поэтому выносим в следующий такт.
    client.auth.onAuthStateChange((evt, session) => {
      setTimeout(() => {
        applySession(session);
        if (evt === 'PASSWORD_RECOVERY') open('recovery');
      }, 0);
    });
  }
  window.DagAuth = { open, close, get user() { return state.user; }, get isAdmin() { return state.isAdmin; } };
})();
