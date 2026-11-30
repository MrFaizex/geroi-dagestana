/* Заполни после создания проекта Supabase. Только publishable/anon key — НИКОГДА service_role. */
window.DAG_SUPABASE_CONFIG = {
  url: 'https://YOUR-PROJECT.supabase.co',
  anonKey: 'YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY'
};
window.dagSupabaseReady = () => {
  const c = window.DAG_SUPABASE_CONFIG || {};
  return !!(window.supabase && c.url && c.anonKey && !c.url.includes('YOUR-PROJECT') && !c.anonKey.includes('YOUR_'));
};
window.dagCreateSupabase = () => window.dagSupabaseReady()
  ? window.supabase.createClient(window.DAG_SUPABASE_CONFIG.url, window.DAG_SUPABASE_CONFIG.anonKey)
  : null;
