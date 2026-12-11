-- 006: dirección y hora disponible del cliente en cada solicitud.
-- La dirección solo la ve el cliente y el profesional que acepta el trabajo.

alter table public.jobs add column if not exists disponible text not null default '';

create table if not exists public.job_address (
  job_id uuid primary key references public.jobs on delete cascade,
  address text not null check (length(trim(address)) between 5 and 200)
);
alter table public.job_address enable row level security;

drop policy if exists "mi direccion" on public.job_address;
create policy "mi direccion" on public.job_address for all to authenticated
  using (exists (select 1 from public.jobs j where j.id = job_id and j.client_id = auth.uid()))
  with check (exists (select 1 from public.jobs j where j.id = job_id and j.client_id = auth.uid()));
drop policy if exists "mfa" on public.job_address;
create policy "mfa" on public.job_address as restrictive for all to authenticated using (public.mfa_ok()) with check (public.mfa_ok());

revoke all on public.job_address from anon, authenticated;
grant select, insert, update on public.job_address to authenticated;

-- Dirección para el cliente o para el profesional con el trabajo aceptado
create or replace function public.job_address_for(job uuid) returns text
language sql stable security definer set search_path = public as $$
  select a.address from job_address a join jobs j on j.id = a.job_id
   where a.job_id = job and public.mfa_ok()
     and (j.client_id = auth.uid()
          or (j.pro_id = auth.uid() and j.status in ('aceptado','terminado')))
$$;
revoke execute on function public.job_address_for(uuid) from public, anon;
grant execute on function public.job_address_for(uuid) to authenticated;
