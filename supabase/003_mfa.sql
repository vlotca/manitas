-- Manitas 003: verificación en 2 pasos (TOTP). Si un usuario la tiene activada,
-- la base de datos le exige haber metido el código (nivel aal2) para leer o escribir nada.
-- Se puede ejecutar varias veces.

create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors where user_id = auth.uid() and status = 'verified')
$$;
grant execute on function public.mfa_ok() to authenticated;

drop policy if exists "mfa" on public.profiles;
create policy "mfa" on public.profiles as restrictive for all to authenticated using (public.mfa_ok()) with check (public.mfa_ok());
drop policy if exists "mfa" on public.jobs;
create policy "mfa" on public.jobs as restrictive for all to authenticated using (public.mfa_ok()) with check (public.mfa_ok());
drop policy if exists "mfa" on public.messages;
create policy "mfa" on public.messages as restrictive for all to authenticated using (public.mfa_ok()) with check (public.mfa_ok());
drop policy if exists "mfa" on public.reviews;
create policy "mfa" on public.reviews as restrictive for all to authenticated using (public.mfa_ok()) with check (public.mfa_ok());
drop policy if exists "mfa fotos" on storage.objects;
create policy "mfa fotos" on storage.objects as restrictive for insert to authenticated with check (public.mfa_ok());

-- Las funciones que saltan RLS también lo comprueban
create or replace function public.my_profile() returns setof public.profiles
language sql stable security definer set search_path = public as
$$ select * from profiles where id = auth.uid() and mfa_ok() $$;

create or replace function public.job_contact(job uuid) returns text
language sql stable security definer set search_path = public as $$
  select p.phone from jobs j
    join profiles p on p.id = case when j.client_id = auth.uid() then j.pro_id else j.client_id end
   where j.id = job and j.status in ('aceptado','terminado')
     and (j.client_id = auth.uid() or j.pro_id = auth.uid()) and mfa_ok()
$$;

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not mfa_ok() then raise exception 'Falta el código de verificación'; end if;
  delete from auth.users where id = auth.uid();
end $$;

create or replace function public.respond_job(job uuid, accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not mfa_ok() then raise exception 'Falta el código de verificación'; end if;
  update jobs set status = case when accept then 'aceptado' else 'rechazado' end,
                  accepted_at = case when accept then now() end
   where id = job and pro_id = auth.uid() and status = 'pendiente';
  if not found then raise exception 'Esta solicitud ya no está pendiente'; end if;
end $$;

create or replace function public.accept_urgencia(job uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not is_pro() or not mfa_ok() then return false; end if;
  update jobs set status = 'aceptado', pro_id = auth.uid(), accepted_at = now()
   where id = job and type = 'urgencia' and status = 'abierta';
  return found;
end $$;

create or replace function public.set_job_status(job uuid, new_status text) returns void
language plpgsql security definer set search_path = public as $$
declare j jobs;
begin
  if not mfa_ok() then raise exception 'Falta el código de verificación'; end if;
  select * into j from jobs where id = job;
  if j.id is null or not (j.client_id = auth.uid() or j.pro_id = auth.uid()) then
    raise exception 'No permitido'; end if;
  if new_status = 'cancelado' and j.client_id = auth.uid() and j.status in ('pendiente','abierta') then
    update jobs set status = 'cancelado' where id = job;
  elsif new_status = 'terminado' and j.status = 'aceptado' then
    update jobs set status = 'terminado', finished_at = now() where id = job;
  else
    raise exception 'Cambio de estado no permitido';
  end if;
end $$;
