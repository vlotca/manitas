-- Manitas: esquema de base de datos para Supabase.
-- Pegar entero en Supabase > SQL Editor > New query > Run. Se puede ejecutar varias veces.

-- ─── Perfiles ───
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  role text not null check (role in ('cliente','pro')),
  name text not null default '',
  email text,
  phone text default '',
  zone text default '',
  zones text[] not null default '{}',
  town text default '',
  trades text[] not null default '{}',
  bio text default '',
  photos text[] not null default '{}',
  available boolean not null default false,
  created_at timestamptz not null default now()
);

-- Crear perfil al registrarse (datos vienen en user_metadata)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, role, name, email, zone, zones, town, available)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'role','cliente'),
          coalesce(new.raw_user_meta_data->>'name',''),
          new.email,
          coalesce(new.raw_user_meta_data->>'zone',''),
          case when coalesce(new.raw_user_meta_data->>'zone','') = '' then '{}'::text[] else array[new.raw_user_meta_data->>'zone'] end,
          coalesce(new.raw_user_meta_data->>'town',''),
          coalesce(new.raw_user_meta_data->>'role','cliente') = 'pro')
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ─── Trabajos (solicitudes directas y urgencias) ───
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles on delete cascade,
  pro_id uuid references public.profiles on delete set null,
  type text not null check (type in ('directa','urgencia')),
  category text not null,
  description text not null default '',
  photos text[] not null default '{}',
  zone text not null default '',
  town text default '',
  urgency text,
  price numeric,
  status text not null check (status in ('pendiente','abierta','aceptado','rechazado','terminado','cancelado')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  finished_at timestamptz
);
alter table public.profiles add column if not exists zones text[] not null default '{}';
alter table public.profiles add column if not exists town text default '';
alter table public.jobs add column if not exists town text default '';

create index if not exists jobs_client_idx on public.jobs (client_id);
create index if not exists jobs_pro_idx on public.jobs (pro_id);
create index if not exists jobs_open_idx on public.jobs (type, status);

-- ─── Mensajes ───
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs on delete cascade,
  sender_id uuid not null references public.profiles on delete cascade,
  text text not null,
  created_at timestamptz not null default now()
);
create index if not exists messages_job_idx on public.messages (job_id, created_at);

-- ─── Valoraciones ───
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs on delete cascade,
  from_id uuid not null references public.profiles on delete cascade,
  to_id uuid not null references public.profiles on delete cascade,
  stars int not null check (stars between 1 and 5),
  comment text default '',
  created_at timestamptz not null default now(),
  unique (job_id, from_id)
);

-- ─── Seguridad (RLS) ───
alter table public.profiles enable row level security;
alter table public.jobs enable row level security;
alter table public.messages enable row level security;
alter table public.reviews enable row level security;

create or replace function public.is_pro() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and role = 'pro') $$;

create or replace function public.is_party(j uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from jobs where id = j and (client_id = auth.uid() or pro_id = auth.uid())) $$;

drop policy if exists "perfiles visibles" on public.profiles;
create policy "perfiles visibles" on public.profiles for select to authenticated using (true);
drop policy if exists "editar mi perfil" on public.profiles;
create policy "editar mi perfil" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "ver mis trabajos" on public.jobs;
create policy "ver mis trabajos" on public.jobs for select to authenticated
  using (client_id = auth.uid() or pro_id = auth.uid()
         or (type = 'urgencia' and status = 'abierta' and public.is_pro()));
drop policy if exists "crear trabajo" on public.jobs;
create policy "crear trabajo" on public.jobs for insert to authenticated
  with check (client_id = auth.uid()
              and ((type = 'directa' and status = 'pendiente' and pro_id is not null)
                or (type = 'urgencia' and status = 'abierta' and pro_id is null)));
-- Los cambios de estado van por funciones (abajo), no hay update directo.

drop policy if exists "ver mensajes" on public.messages;
create policy "ver mensajes" on public.messages for select to authenticated using (public.is_party(job_id));
drop policy if exists "enviar mensaje" on public.messages;
create policy "enviar mensaje" on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and public.is_party(job_id));

drop policy if exists "ver valoraciones" on public.reviews;
create policy "ver valoraciones" on public.reviews for select to authenticated using (true);
drop policy if exists "valorar" on public.reviews;
create policy "valorar" on public.reviews for insert to authenticated
  with check (from_id = auth.uid() and exists (
    select 1 from public.jobs j where j.id = job_id and j.status = 'terminado'
      and ((j.client_id = auth.uid() and j.pro_id = to_id) or (j.pro_id = auth.uid() and j.client_id = to_id))));

-- ─── Cambios de estado ───
create or replace function public.respond_job(job uuid, accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update jobs set status = case when accept then 'aceptado' else 'rechazado' end,
                  accepted_at = case when accept then now() end
   where id = job and pro_id = auth.uid() and status = 'pendiente';
  if not found then raise exception 'Esta solicitud ya no está pendiente'; end if;
end $$;

-- El primero que acepta se lo queda (update atómico)
create or replace function public.accept_urgencia(job uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not is_pro() then return false; end if;
  update jobs set status = 'aceptado', pro_id = auth.uid(), accepted_at = now()
   where id = job and type = 'urgencia' and status = 'abierta';
  return found;
end $$;

create or replace function public.set_job_status(job uuid, new_status text) returns void
language plpgsql security definer set search_path = public as $$
declare j jobs;
begin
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

-- ─── Fotos ───
insert into storage.buckets (id, name, public) values ('fotos', 'fotos', true)
  on conflict (id) do nothing;
drop policy if exists "subir mis fotos" on storage.objects;
create policy "subir mis fotos" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ─── Permisos de la API (los proyectos nuevos de Supabase no los dan por defecto) ───
grant usage on schema public to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert on public.jobs, public.messages, public.reviews to authenticated;
grant execute on function public.respond_job(uuid, boolean), public.accept_urgencia(uuid),
  public.set_job_status(uuid, text), public.is_pro(), public.is_party(uuid) to authenticated;

-- ─── Privacidad (ver también 002_privacidad.sql) ───
-- Teléfono y email ya no se pueden leer directamente: solo columnas públicas
revoke select on public.profiles from authenticated, anon;
grant select (id, role, name, zone, zones, town, trades, bio, photos, available, created_at)
  on public.profiles to authenticated;

drop view if exists public.profiles_rated;
create view public.profiles_rated with (security_invoker = on) as
  select p.id, p.role, p.name, p.zone, p.zones, p.town, p.trades, p.bio, p.photos, p.available, p.created_at,
         r.rating, coalesce(r.reviews_count, 0) as reviews_count
  from public.profiles p
  left join (select to_id, avg(stars)::float as rating, count(*) as reviews_count
             from public.reviews group by to_id) r on r.to_id = p.id;
grant select on public.profiles_rated to authenticated;

-- Mi perfil completo (con teléfono y email)
create or replace function public.my_profile() returns setof public.profiles
language sql stable security definer set search_path = public as
$$ select * from profiles where id = auth.uid() $$;

-- Teléfono de la otra parte, solo si hay trabajo aceptado o terminado entre los dos
create or replace function public.job_contact(job uuid) returns text
language sql stable security definer set search_path = public as $$
  select p.phone from jobs j
    join profiles p on p.id = case when j.client_id = auth.uid() then j.pro_id else j.client_id end
   where j.id = job and j.status in ('aceptado','terminado')
     and (j.client_id = auth.uid() or j.pro_id = auth.uid())
$$;

-- Borrar mi cuenta (RGPD): borra usuario, perfil, trabajos, mensajes y valoraciones en cascada
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  delete from auth.users where id = auth.uid();
end $$;

revoke execute on function public.my_profile(), public.job_contact(uuid), public.delete_my_account() from public, anon;
grant execute on function public.my_profile(), public.job_contact(uuid), public.delete_my_account() to authenticated;

-- ─── Verificación en 2 pasos (ver también 003_mfa.sql) ───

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
