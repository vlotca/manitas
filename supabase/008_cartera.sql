-- 008: "Mis profesionales" — el cliente guarda profesionales en su cartera.
create table if not exists public.favorites (
  client_id uuid not null default auth.uid() references public.profiles on delete cascade,
  pro_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (client_id, pro_id)
);
alter table public.favorites enable row level security;

drop policy if exists "mi cartera" on public.favorites;
create policy "mi cartera" on public.favorites for all to authenticated
  using (client_id = auth.uid())
  with check (client_id = auth.uid() and pro_id <> auth.uid()
              and exists (select 1 from public.profiles p where p.id = pro_id and p.role = 'pro'));
drop policy if exists "mfa" on public.favorites;
create policy "mfa" on public.favorites as restrictive for all to authenticated using (public.mfa_ok()) with check (public.mfa_ok());

revoke all on public.favorites from anon, authenticated;
grant select, insert, delete on public.favorites to authenticated;
