-- Run once in Supabase > SQL editor. Needs the existing lcs_is_admin() function.
create table if not exists lcs_official_entries(id bigint generated always as identity primary key, list_id text not null, pos int not null default 999,
  name text not null, name2 text, image text, image2 text, slug text, slug2 text, note text);
create table if not exists lcs_articles(id bigint generated always as identity primary key, title text not null, summary text, image text, author text, created_at timestamptz default now());
create table if not exists lcs_chapter_reviews(id bigint generated always as identity primary key, title text not null, chapter text, author text, excerpt text, created_at timestamptz default now());
create table if not exists lcs_presence(user_id uuid primary key, name text, page text, seen_at timestamptz default now());
alter table lcs_official_entries enable row level security; alter table lcs_articles enable row level security;
alter table lcs_chapter_reviews enable row level security;  alter table lcs_presence enable row level security;
do $$ declare t text; begin foreach t in array array['lcs_official_entries','lcs_articles','lcs_chapter_reviews'] loop
  execute format('drop policy if exists "read all" on %I; create policy "read all" on %I for select using (true);', t, t);
  execute format('drop policy if exists "admin write" on %I; create policy "admin write" on %I for all using (lcs_is_admin()) with check (lcs_is_admin());', t, t);
end loop; end $$;
drop policy if exists "own beat" on lcs_presence; create policy "own beat" on lcs_presence for all using (auth.uid()=user_id) with check (auth.uid()=user_id);
drop policy if exists "admin sees online" on lcs_presence; create policy "admin sees online" on lcs_presence for select using (lcs_is_admin());
create or replace function lcs_recent_logins(p_limit int default 10) returns table(name text, last_sign_in_at timestamptz)
language plpgsql security definer set search_path=public,auth as $$
begin if not lcs_is_admin() then raise exception 'admin only'; end if;
  return query select coalesce(u.raw_user_meta_data->>'username', split_part(u.email,'@',1)), u.last_sign_in_at from auth.users u
  where u.last_sign_in_at is not null order by u.last_sign_in_at desc limit p_limit; end $$;

-- User rankings (one saved list per user per category; shown on the user's profile)
create table if not exists lcs_user_rankings(user_id uuid not null references auth.users on delete cascade, category text not null,
  items jsonb not null default '[]', updated_at timestamptz default now(), primary key(user_id, category));
alter table lcs_user_rankings enable row level security;
drop policy if exists "rankings readable" on lcs_user_rankings; create policy "rankings readable" on lcs_user_rankings for select using (true);
drop policy if exists "own rankings" on lcs_user_rankings; create policy "own rankings" on lcs_user_rankings for all using (auth.uid()=user_id) with check (auth.uid()=user_id);

-- Character profiles filled in through character-form.html (merged over characters-data.js on the profile page)
create table if not exists lcs_character_profiles(slug text primary key, data jsonb not null, updated_at timestamptz default now());
alter table lcs_character_profiles enable row level security;
drop policy if exists "profiles readable" on lcs_character_profiles; create policy "profiles readable" on lcs_character_profiles for select using (true);
drop policy if exists "admin writes profiles" on lcs_character_profiles; create policy "admin writes profiles" on lcs_character_profiles for all using (lcs_is_admin()) with check (lcs_is_admin());
