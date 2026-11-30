-- =====================================================================
-- A.D. Engineering — Step 17: Quotations made in the Main Admin (/editor/ → 📄 Quotation)
--   no          = quotation number printed as "No:#00533" (unique; the app continues from 00533)
--   items       = [{ "d": description, "q": quantity, "u": "ft" | "Nos" | "sq.ft" | "m", "p": unit price (Rs.), "pid": product id or null }]
--   notes       = the bullet lines under the table
-- Customer names and phone numbers are private: ONLY admins can read or change quotations.
-- =====================================================================
create table if not exists public.quotations (
  id          uuid primary key default gen_random_uuid(),
  no          integer not null unique check (no > 0),
  qdate       date not null default current_date,
  customer    text not null default '',
  phone       text not null default '',
  prepared_by text not null default '',
  color       text not null default '',
  items       jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  notes       jsonb not null default '[]'::jsonb check (jsonb_typeof(notes) = 'array'),
  total       numeric(14,2) not null default 0,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists quotations_created_idx on public.quotations (created_at desc);

alter table public.quotations enable row level security;
drop policy if exists "quotations admin read" on public.quotations;
create policy "quotations admin read" on public.quotations for select to authenticated using (public.is_admin());
drop policy if exists "quotations admin insert" on public.quotations;
create policy "quotations admin insert" on public.quotations for insert to authenticated with check (public.is_admin());
drop policy if exists "quotations admin update" on public.quotations;
create policy "quotations admin update" on public.quotations for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "quotations admin delete" on public.quotations;
create policy "quotations admin delete" on public.quotations for delete to authenticated using (public.is_admin());

revoke all on public.quotations from anon;
grant select, insert, update, delete on public.quotations to authenticated;

-- keep updated_at fresh
create or replace function public.quotations_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists quotations_touch on public.quotations;
create trigger quotations_touch before update on public.quotations for each row execute function public.quotations_touch();
