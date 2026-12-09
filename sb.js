/* Supabase connection. Paste your two values from Supabase > Project Settings > API.
   The anon/publishable key is safe in the browser ONLY because Row Level Security is on. Never paste the service_role key. */
(function () {
  var SUPABASE_URL = 'https://YOUR-PROJECT-REF.supabase.co';
  var SUPABASE_KEY = 'YOUR-ANON-OR-PUBLISHABLE-KEY';
  if (window.supabaseClient || !window.supabase) return;
  window.supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
})();
