-- =====================================================================
-- 18 · AI house visualiser ("ඔබේ නිවසට සවි කර බලන්න")
-- The edge function supabase/functions/house-ai sends a customer's house photo to Google Gemini.
-- Each call costs money, so this keeps a small log and caps the use:
--   · per visitor (hashed IP — the raw IP is never stored) and
--   · for the whole site, per day.
-- Only the edge function (service role) can touch this table; the public cannot read it.
-- =====================================================================
create table if not exists public.house_ai_log (
  id         bigint generated always as identity primary key,
  who        text not null,                 -- sha-256 of (salt + IP), not the IP itself
  created_at timestamptz not null default now()
);
create index if not exists house_ai_log_who_idx on public.house_ai_log (who, created_at desc);
create index if not exists house_ai_log_time_idx on public.house_ai_log (created_at desc);

alter table public.house_ai_log enable row level security;   -- no policies: anon / authenticated get nothing
revoke all on public.house_ai_log from anon, authenticated;

-- true = allowed (and the use is logged); false = over the limit
create or replace function public.house_ai_take(p_who text, p_per_who int, p_per_day int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n_who int; n_all int;
begin
  perform pg_advisory_xact_lock(hashtext('house_ai_take'));
  select count(*) into n_who from public.house_ai_log where who = p_who and created_at > now() - interval '1 day';
  select count(*) into n_all from public.house_ai_log where created_at > now() - interval '1 day';
  if n_who >= p_per_who or n_all >= p_per_day then return false; end if;
  insert into public.house_ai_log (who) values (p_who);
  delete from public.house_ai_log where created_at < now() - interval '30 days';
  return true;
end $$;
revoke all on function public.house_ai_take(text, int, int) from public, anon, authenticated;
grant execute on function public.house_ai_take(text, int, int) to service_role;
