/* Supabase connection. Only the Project URL and the PUBLISHABLE key (sb_publishable_...) belong here.
   Never put a secret key (sb_secret_... or service_role) in any file on this site. */
var SUPABASE_URL = 'https://urfjevyiitjyfeyypzse.supabase.co';
var SUPABASE_ANON_KEY = 'sb_publishable_tOzWENyob2ag4d0RvCGcLg_RU59o6sA'; // publishable key (safe in browser code)

(function () {
  if (typeof SUPABASE_URL === 'undefined') { return; }
  if (!window.supabase) { window.sb = null; window.sbError = 'The Supabase library did not load. Check your internet connection and that the supabase-js script line is above supabase-client.js.'; console.error(window.sbError); return; }
  if (/PASTE_/.test(SUPABASE_URL + SUPABASE_ANON_KEY)) { window.sb = null; window.sbError = 'supabase-client.js still has PASTE_ placeholders. Replace it with the newest copy.'; console.error(window.sbError); return; }
  /* Other scripts use window.sb */
  window.sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
})();
