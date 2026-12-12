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

-- ─── Mejoras (ver también 004_mejoras.sql) ───

create extension if not exists pg_net;

-- ─── Columnas nuevas ───
alter table public.profiles add column if not exists avatar text;
alter table public.profiles add column if not exists verif_status text not null default 'none';
alter table public.profiles add column if not exists verif_doc text;
alter table public.profiles add column if not exists blocked boolean not null default false;
alter table public.messages add column if not exists photo text;

-- Lectura: solo columnas públicas. Escritura: solo las que el usuario puede cambiar.
revoke select, update on public.profiles from authenticated, anon;
grant select (id, role, name, zone, zones, town, trades, bio, photos, avatar, available, verif_status, blocked, created_at)
  on public.profiles to authenticated, anon;
grant update (name, phone, zone, zones, town, trades, bio, photos, avatar, available) on public.profiles to authenticated;

-- ─── Administradores ───
create table if not exists public.admins (email text primary key);
alter table public.admins enable row level security;
insert into public.admins values ('sllotca@gmail.com'), ('sllotca+manitas@gmail.com') on conflict do nothing;

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from admins where email = auth.jwt()->>'email') $$;

-- Cuenta en regla: código 2FA metido si lo tiene activado, y no bloqueada por el administrador
create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select (coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
          or not exists (select 1 from auth.mfa_factors where user_id = auth.uid() and status = 'verified'))
     and not coalesce((select blocked from public.profiles where id = auth.uid()), false)
$$;

-- ─── Perfiles visibles (y perfil público de profesionales sin cuenta) ───
drop policy if exists "perfiles visibles" on public.profiles;
create policy "perfiles visibles" on public.profiles for select to authenticated using (not blocked or id = auth.uid());
drop policy if exists "perfiles publicos" on public.profiles;
create policy "perfiles publicos" on public.profiles for select to anon using (role = 'pro' and not blocked);

drop view if exists public.profiles_rated;
create view public.profiles_rated with (security_invoker = on) as
  select p.id, p.role, p.name, p.zone, p.zones, p.town, p.trades, p.bio, p.photos, p.avatar, p.available,
         p.verif_status, p.created_at, r.rating, coalesce(r.reviews_count, 0) as reviews_count
  from public.profiles p
  left join (select to_id, avg(stars)::float as rating, count(*) as reviews_count
             from public.reviews group by to_id) r on r.to_id = p.id;
grant select on public.profiles_rated to authenticated, anon;

grant select on public.reviews to anon;
drop policy if exists "valoraciones publicas" on public.reviews;
create policy "valoraciones publicas" on public.reviews for select to anon using (true);

-- ─── Bloqueos entre usuarios ───
create table if not exists public.blocks (
  blocker uuid not null references public.profiles on delete cascade,
  blocked uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked)
);
alter table public.blocks enable row level security;
grant select, insert, delete on public.blocks to authenticated;
drop policy if exists "mis bloqueos" on public.blocks;
create policy "mis bloqueos" on public.blocks for all to authenticated
  using (blocker = auth.uid() and public.mfa_ok()) with check (blocker = auth.uid() and public.mfa_ok());

create or replace function public.blocked_between(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from blocks where (blocker = a and blocked = b) or (blocker = b and blocked = a)) $$;

-- ─── Denuncias ───
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles on delete cascade,
  target_id uuid not null references public.profiles on delete cascade,
  job_id uuid references public.jobs on delete set null,
  reason text not null,
  status text not null default 'pendiente' check (status in ('pendiente','resuelta')),
  admin_note text,
  created_at timestamptz not null default now()
);
alter table public.reports enable row level security;
grant select, insert on public.reports to authenticated;
drop policy if exists "mis denuncias" on public.reports;
create policy "mis denuncias" on public.reports for select to authenticated using (reporter_id = auth.uid());
drop policy if exists "denunciar" on public.reports;
create policy "denunciar" on public.reports for insert to authenticated
  with check (reporter_id = auth.uid() and status = 'pendiente' and admin_note is null and public.mfa_ok());

-- ─── Ofertas: una solicitud se envía a varios profesionales; el primero que acepta se la queda ───
create table if not exists public.job_offers (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs on delete cascade,
  pro_id uuid not null references public.profiles on delete cascade,
  round int not null default 1,
  status text not null default 'pendiente' check (status in ('pendiente','aceptada','rechazada','expirada')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (job_id, pro_id)
);
create index if not exists job_offers_pro_idx on public.job_offers (pro_id, status);
alter table public.job_offers enable row level security;
grant select on public.job_offers to authenticated;
drop policy if exists "ver ofertas" on public.job_offers;
create policy "ver ofertas" on public.job_offers for select to authenticated
  using (public.mfa_ok() and (pro_id = auth.uid()
         or exists (select 1 from public.jobs j where j.id = job_id and j.client_id = auth.uid())));

create or replace function public.has_offer(j uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from job_offers where job_id = j and pro_id = auth.uid()) $$;

-- Las solicitudes directas se crean sin profesional; se le asigna al aceptar
drop policy if exists "crear trabajo" on public.jobs;
create policy "crear trabajo" on public.jobs for insert to authenticated
  with check (client_id = auth.uid() and pro_id is null
              and ((type = 'directa' and status = 'pendiente') or (type = 'urgencia' and status = 'abierta')));
drop policy if exists "ver mis trabajos" on public.jobs;
create policy "ver mis trabajos" on public.jobs for select to authenticated
  using (client_id = auth.uid() or pro_id = auth.uid() or public.has_offer(id)
         or (type = 'urgencia' and status = 'abierta' and public.is_pro()));

-- Horas que tiene un profesional para responder antes de que el cliente pueda ampliar
create or replace function public.offer_hours() returns int language sql immutable as $$ select 24 $$;

create or replace function public.cat_name(c text) returns text language sql immutable as $$
  select case c when 'fontaneria' then 'Fontanería' when 'electricidad' then 'Electricidad'
    when 'albanileria' then 'Albañilería' when 'carpinteria' then 'Carpintería'
    when 'pintura' then 'Pintura' when 'manitas' then 'Manitas' else c end $$;

-- Enviar la solicitud: a un profesional concreto (target) o a los 3 más cercanos que no se hayan pedido antes
create or replace function public.send_offers(job uuid, target uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare j jobs; r int; n int;
begin
  if not mfa_ok() then raise exception 'Falta el código de verificación'; end if;
  select * into j from jobs where id = job;
  if j.id is null or j.client_id <> auth.uid() then raise exception 'No permitido'; end if;
  if j.type <> 'directa' or j.status <> 'pendiente' then raise exception 'Esta solicitud ya no está abierta'; end if;
  if exists (select 1 from job_offers where job_id = job and status = 'pendiente'
             and created_at > now() - make_interval(hours => offer_hours())) then
    raise exception 'Espera a que respondan los profesionales a los que ya se ha enviado';
  end if;
  update job_offers set status = 'expirada' where job_id = job and status = 'pendiente';
  select coalesce(max(round), 0) + 1 into r from job_offers where job_id = job;

  insert into job_offers (job_id, pro_id, round)
  select job, p.id, r from profiles p
   left join (select to_id, avg(stars) as rating from reviews group by to_id) rv on rv.to_id = p.id
   where p.role = 'pro' and not p.blocked and p.id <> auth.uid()
     and (target is null or p.id = target)
     and (target is not null or (j.category = any(p.trades) and j.zone = any(p.zones)))
     and not exists (select 1 from job_offers o where o.job_id = job and o.pro_id = p.id)
     and not blocked_between(auth.uid(), p.id)
   order by coalesce(lower(p.town) = lower(j.town), false) desc, rv.rating desc nulls last, random()
   limit case when target is null then 3 else 1 end;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No quedan más profesionales disponibles para este trabajo en tu zona'; end if;
  return n;
end $$;

create or replace function public.accept_offer(offer uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare o job_offers;
begin
  if not mfa_ok() then return false; end if;
  select * into o from job_offers where id = offer and pro_id = auth.uid() and status = 'pendiente';
  if o.id is null then return false; end if;
  if o.created_at < now() - make_interval(hours => offer_hours()) then
    update job_offers set status = 'expirada' where id = offer; return false; end if;
  update jobs set status = 'aceptado', pro_id = auth.uid(), accepted_at = now()
   where id = o.job_id and status = 'pendiente' and pro_id is null;
  if not found then update job_offers set status = 'expirada' where id = offer; return false; end if;
  update job_offers set status = 'aceptada', responded_at = now() where id = offer;
  update job_offers set status = 'expirada' where job_id = o.job_id and id <> offer and status = 'pendiente';
  return true;
end $$;

create or replace function public.reject_offer(offer uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o job_offers; j jobs;
begin
  if not mfa_ok() then raise exception 'Falta el código de verificación'; end if;
  update job_offers set status = 'rechazada', responded_at = now()
   where id = offer and pro_id = auth.uid() and status = 'pendiente' returning * into o;
  if o.id is null then raise exception 'Esta solicitud ya no está pendiente'; end if;
  if not exists (select 1 from job_offers where job_id = o.job_id and status = 'pendiente') then
    select * into j from jobs where id = o.job_id;
    perform notify_user(j.client_id, 'Nadie ha aceptado todavía',
      'Tu solicitud de ' || cat_name(j.category) || ' no ha sido aceptada. Puedes enviarla a otros profesionales.',
      '#/trabajo/' || j.id);
  end if;
end $$;

drop function if exists public.respond_job(uuid, boolean);

create or replace function public.accept_urgencia(job uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if not is_pro() or not mfa_ok() then return false; end if;
  select client_id into c from jobs where id = job;
  if blocked_between(auth.uid(), c) then return false; end if;
  update jobs set status = 'aceptado', pro_id = auth.uid(), accepted_at = now()
   where id = job and type = 'urgencia' and status = 'abierta';
  return found;
end $$;

-- ─── Presupuestos ───
create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs on delete cascade,
  pro_id uuid not null references public.profiles on delete cascade,
  amount numeric not null check (amount >= 0),
  fecha date,
  notes text default '',
  status text not null default 'pendiente' check (status in ('pendiente','aceptado','rechazado')),
  created_at timestamptz not null default now()
);
alter table public.quotes enable row level security;
grant select, insert on public.quotes to authenticated;
drop policy if exists "ver presupuestos" on public.quotes;
create policy "ver presupuestos" on public.quotes for select to authenticated using (public.is_party(job_id) and public.mfa_ok());
drop policy if exists "enviar presupuesto" on public.quotes;
create policy "enviar presupuesto" on public.quotes for insert to authenticated
  with check (pro_id = auth.uid() and status = 'pendiente' and public.mfa_ok()
    and exists (select 1 from public.jobs j where j.id = job_id and j.pro_id = auth.uid() and j.status = 'aceptado'));

create or replace function public.respond_quote(quote uuid, accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare q quotes;
begin
  if not mfa_ok() then raise exception 'Falta el código de verificación'; end if;
  update quotes set status = case when accept then 'aceptado' else 'rechazado' end
   where id = quote and status = 'pendiente'
     and exists (select 1 from jobs j where j.id = quotes.job_id and j.client_id = auth.uid())
  returning * into q;
  if q.id is null then raise exception 'Este presupuesto ya no está pendiente'; end if;
  perform notify_user(q.pro_id, case when accept then 'Presupuesto aceptado ✅' else 'Presupuesto rechazado' end,
    'Presupuesto de ' || q.amount || ' €', '#/trabajo/' || q.job_id);
end $$;

-- ─── Verificación de profesionales ───
insert into storage.buckets (id, name, public) values ('documentos', 'documentos', false) on conflict (id) do nothing;
drop policy if exists "subir mis documentos" on storage.objects;
create policy "subir mis documentos" on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "ver documentos" on storage.objects;
create policy "ver documentos" on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

create or replace function public.request_verification(doc text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not mfa_ok() or not is_pro() then raise exception 'No permitido'; end if;
  if split_part(doc, '/', 1) <> auth.uid()::text then raise exception 'No permitido'; end if;
  update profiles set verif_doc = doc, verif_status = 'pendiente' where id = auth.uid();
end $$;

-- ─── Funciones del administrador ───
create or replace function public.admin_users(q text default '') returns json
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'No permitido'; end if;
  return (select coalesce(json_agg(x order by x.created_at desc), '[]') from (
    select p.id, u.email, p.name, p.role, p.town, p.zone, p.phone, p.verif_status, p.verif_doc, p.blocked, p.created_at,
           (select count(*) from jobs j where j.client_id = p.id or j.pro_id = p.id) as jobs
      from profiles p join auth.users u on u.id = p.id
     where q = '' or p.name ilike '%' || q || '%' or u.email ilike '%' || q || '%' or p.town ilike '%' || q || '%'
     order by p.created_at desc limit 200) x);
end $$;

create or replace function public.admin_jobs() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No permitido'; end if;
  return (select coalesce(json_agg(x order by x.created_at desc), '[]') from (
    select j.id, j.type, j.category, j.status, j.town, j.zone, j.description, j.created_at,
           c.name as client_name, p.name as pro_name
      from jobs j join profiles c on c.id = j.client_id left join profiles p on p.id = j.pro_id
     order by j.created_at desc limit 200) x);
end $$;

create or replace function public.admin_reports() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No permitido'; end if;
  return (select coalesce(json_agg(x order by x.status desc, x.created_at desc), '[]') from (
    select r.*, a.name as reporter_name, t.name as target_name, t.blocked as target_blocked
      from reports r join profiles a on a.id = r.reporter_id join profiles t on t.id = r.target_id
     order by r.created_at desc limit 200) x);
end $$;

create or replace function public.admin_set_blocked(uid uuid, value boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No permitido'; end if;
  update profiles set blocked = value, available = case when value then false else available end where id = uid;
end $$;

create or replace function public.admin_set_verif(uid uuid, value text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() or value not in ('none','pendiente','verificado','rechazado') then raise exception 'No permitido'; end if;
  update profiles set verif_status = value where id = uid;
  perform notify_user(uid, case value when 'verificado' then 'Perfil verificado ✅' else 'Verificación revisada' end,
    case value when 'verificado' then 'Ya tienes la insignia de profesional verificado.'
               else 'Revisa tu perfil: no hemos podido verificar el documento.' end, '#/perfil');
end $$;

create or replace function public.admin_resolve_report(rid uuid, note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No permitido'; end if;
  update reports set status = 'resuelta', admin_note = note where id = rid;
end $$;

-- ─── Avisos (notificaciones push) ───
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references public.profiles on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
drop policy if exists "mis avisos" on public.push_subscriptions;
create policy "mis avisos" on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Ajustes internos (no accesibles desde la app): push_url y push_secret
create table if not exists public.app_secrets (key text primary key, value text not null);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;

create or replace function public.notify_user(uid uuid, title text, body text, url text) returns void
language plpgsql security definer set search_path = public as $$
declare purl text; psecret text;
begin
  select value into purl from app_secrets where key = 'push_url';
  select value into psecret from app_secrets where key = 'push_secret';
  if purl is null or uid is null then return; end if;
  if not exists (select 1 from push_subscriptions where user_id = uid) then return; end if;
  perform net.http_post(url := purl,
    body := jsonb_build_object('user_id', uid, 'title', title, 'body', body, 'url', url),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', psecret));
exception when others then
  raise warning 'notify_user: %', sqlerrm; -- un fallo al avisar nunca debe romper la operación
end $$;
revoke execute on function public.notify_user(uuid, text, text, text) from public, anon, authenticated;

-- Disparadores que generan avisos
create or replace function public.trg_offer_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare j jobs;
begin
  select * into j from jobs where id = new.job_id;
  perform notify_user(new.pro_id, 'Nueva solicitud: ' || cat_name(j.category),
    coalesce(nullif(j.town, ''), j.zone) || ' · ' || left(j.description, 80), '#/trabajo/' || j.id);
  return new;
end $$;
drop trigger if exists offer_notify on public.job_offers;
create trigger offer_notify after insert on public.job_offers for each row execute function public.trg_offer_notify();

create or replace function public.trg_job_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record; other uuid; pname text;
begin
  if tg_op = 'INSERT' and new.type = 'urgencia' then
    for p in select id from profiles where role = 'pro' and available and not blocked
              and new.category = any(trades) and new.zone = any(zones) and id <> new.client_id
              and not blocked_between(id, new.client_id) loop
      perform notify_user(p.id, '🚨 Urgencia: ' || cat_name(new.category) || ' · ' || coalesce(new.price::text, '') || ' €',
        coalesce(nullif(new.town, ''), new.zone) || ' · ' || left(new.description, 80), '#/trabajo/' || new.id);
    end loop;
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'aceptado' then
      select name into pname from profiles where id = new.pro_id;
      perform notify_user(new.client_id, '¡Aceptado! ' || cat_name(new.category),
        coalesce(pname, 'Un profesional') || ' se encarga de tu trabajo. Ya podéis hablar por el chat.', '#/trabajo/' || new.id);
    elsif new.status = 'terminado' then
      other := case when auth.uid() = new.client_id then new.pro_id else new.client_id end;
      perform notify_user(other, 'Trabajo terminado', 'Valora cómo ha ido: ' || cat_name(new.category), '#/trabajo/' || new.id);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists job_notify on public.jobs;
create trigger job_notify after insert or update on public.jobs for each row execute function public.trg_job_notify();

create or replace function public.trg_message_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare j jobs; sname text;
begin
  select * into j from jobs where id = new.job_id;
  select name into sname from profiles where id = new.sender_id;
  perform notify_user(case when new.sender_id = j.client_id then j.pro_id else j.client_id end,
    'Mensaje de ' || coalesce(sname, ''), case when new.photo is not null and new.text = '' then '📷 Foto' else left(new.text, 100) end,
    '#/trabajo/' || j.id);
  return new;
end $$;
drop trigger if exists message_notify on public.messages;
create trigger message_notify after insert on public.messages for each row execute function public.trg_message_notify();

create or replace function public.trg_quote_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare j jobs;
begin
  select * into j from jobs where id = new.job_id;
  perform notify_user(j.client_id, 'Nuevo presupuesto: ' || new.amount || ' €', cat_name(j.category) || '. Ábrelo para aceptarlo.', '#/trabajo/' || j.id);
  return new;
end $$;
drop trigger if exists quote_notify on public.quotes;
create trigger quote_notify after insert on public.quotes for each row execute function public.trg_quote_notify();

-- ─── Permisos de funciones ───
revoke execute on function public.send_offers(uuid, uuid), public.accept_offer(uuid), public.reject_offer(uuid),
  public.respond_quote(uuid, boolean), public.request_verification(text), public.admin_users(text), public.admin_jobs(),
  public.admin_reports(), public.admin_set_blocked(uuid, boolean), public.admin_set_verif(uuid, text),
  public.admin_resolve_report(uuid, text) from public, anon;
grant execute on function public.send_offers(uuid, uuid), public.accept_offer(uuid), public.reject_offer(uuid),
  public.respond_quote(uuid, boolean), public.request_verification(text), public.admin_users(text), public.admin_jobs(),
  public.admin_reports(), public.admin_set_blocked(uuid, boolean), public.admin_set_verif(uuid, text),
  public.admin_resolve_report(uuid, text), public.is_admin(), public.blocked_between(uuid, uuid), public.has_offer(uuid)
  to authenticated;

-- ─── Caducidad y reparto (ver también 005_caducidad.sql) ───

create extension if not exists pg_cron with schema pg_catalog;

alter table public.jobs drop constraint if exists jobs_status_check;
alter table public.jobs add constraint jobs_status_check
  check (status in ('pendiente','abierta','aceptado','rechazado','terminado','cancelado','caducada'));
alter table public.job_offers add column if not exists notified_expired boolean not null default false;
alter table public.job_offers add column if not exists missed boolean not null default false; -- caducó sin que el profesional respondiera

create or replace function public.urgencia_minutes() returns int language sql immutable as $$ select 30 $$;

-- ¿Está ocupado? (solicitud sin responder o urgencia aceptada sin terminar en las últimas 6 h)
create or replace function public.pro_busy(uid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from job_offers o where o.pro_id = uid and o.status = 'pendiente'
                   and o.created_at > now() - make_interval(hours => offer_hours()))
      or exists (select 1 from jobs j where j.pro_id = uid and j.type = 'urgencia' and j.status = 'aceptado'
                   and j.accepted_at > now() - interval '6 hours')
$$;

-- Solicitudes que dejó caducar sin responder en los últimos 30 días
create or replace function public.pro_missed(uid uuid) returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from job_offers where pro_id = uid and missed and created_at > now() - interval '30 days'
$$;

create or replace function public.my_activity() returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'sin_responder', pro_missed(auth.uid()),
    'respondidas', (select count(*) from job_offers where pro_id = auth.uid() and responded_at is not null
                      and created_at > now() - interval '30 days'))
  where mfa_ok()
$$;

-- Avisar a los profesionales disponibles de una urgencia (los ocupados no)
create or replace function public.broadcast_urgencia(j jobs) returns void
language plpgsql security definer set search_path = public as $$
declare p record;
begin
  for p in select id from profiles where role = 'pro' and available and not blocked
            and j.category = any(trades) and j.zone = any(zones) and id <> j.client_id
            and not blocked_between(id, j.client_id) and not pro_busy(id) and pro_missed(id) < 3 loop
    perform notify_user(p.id, '🚨 Urgencia: ' || cat_name(j.category) || ' · ' || coalesce(j.price::text, '') || ' €',
      coalesce(nullif(j.town, ''), j.zone) || ' · ' || left(j.description, 80) || ' · caduca en ' || urgencia_minutes() || ' min',
      '#/trabajo/' || j.id);
  end loop;
end $$;

create or replace function public.trg_job_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare other uuid; pname text;
begin
  if tg_op = 'INSERT' and new.type = 'urgencia' then
    perform broadcast_urgencia(new);
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'abierta' and new.type = 'urgencia' then
      perform broadcast_urgencia(new);
    elsif new.status = 'aceptado' then
      select name into pname from profiles where id = new.pro_id;
      perform notify_user(new.client_id, '¡Aceptado! ' || cat_name(new.category),
        coalesce(pname, 'Un profesional') || ' se encarga de tu trabajo. Ya podéis hablar por el chat.', '#/trabajo/' || new.id);
    elsif new.status = 'terminado' then
      other := case when auth.uid() = new.client_id then new.pro_id else new.client_id end;
      perform notify_user(other, 'Trabajo terminado', 'Valora cómo ha ido: ' || cat_name(new.category), '#/trabajo/' || new.id);
    end if;
  end if;
  return new;
end $$;

-- Enviar a los 3 más adecuados: primero los que responden, los no ocupados, los de la misma localidad,
-- verificados y mejor valorados. Nunca repite.
create or replace function public.send_offers(job uuid, target uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare j jobs; r int; n int;
begin
  if not mfa_ok() then raise exception 'Falta el código de verificación'; end if;
  select * into j from jobs where id = job;
  if j.id is null or j.client_id <> auth.uid() then raise exception 'No permitido'; end if;
  if j.type <> 'directa' or j.status <> 'pendiente' then raise exception 'Esta solicitud ya no está abierta'; end if;
  if exists (select 1 from job_offers where job_id = job and status = 'pendiente'
             and created_at > now() - make_interval(hours => offer_hours())) then
    raise exception 'Espera a que respondan los profesionales a los que ya se ha enviado';
  end if;
  update job_offers set status = 'expirada', missed = true where job_id = job and status = 'pendiente';
  select coalesce(max(round), 0) + 1 into r from job_offers where job_id = job;

  insert into job_offers (job_id, pro_id, round)
  select job, p.id, r from profiles p
   left join (select to_id, avg(stars) as rating from reviews group by to_id) rv on rv.to_id = p.id
   where p.role = 'pro' and not p.blocked and p.id <> auth.uid()
     and (target is null or p.id = target)
     and (target is not null or (j.category = any(p.trades) and j.zone = any(p.zones)))
     and not exists (select 1 from job_offers o where o.job_id = job and o.pro_id = p.id)
     and not blocked_between(auth.uid(), p.id)
   order by (pro_missed(p.id) >= 3) asc, pro_busy(p.id) asc,
            coalesce(lower(p.town) = lower(j.town), false) desc,
            (p.verif_status = 'verificado') desc, pro_missed(p.id) asc, rv.rating desc nulls last, random()
   limit case when target is null then 3 else 1 end;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No quedan más profesionales disponibles para este trabajo en tu zona'; end if;
  return n;
end $$;

-- Aceptar urgencia solo dentro de su plazo
create or replace function public.accept_urgencia(job uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if not is_pro() or not mfa_ok() then return false; end if;
  select client_id into c from jobs where id = job;
  if blocked_between(auth.uid(), c) then return false; end if;
  update jobs set status = 'aceptado', pro_id = auth.uid(), accepted_at = now()
   where id = job and type = 'urgencia' and status = 'abierta'
     and created_at > now() - make_interval(mins => urgencia_minutes());
  return found;
end $$;

-- Cliente: volver a lanzar una urgencia caducada (otros 30 min)
create or replace function public.reopen_urgencia(job uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not mfa_ok() then raise exception 'Falta el código de verificación'; end if;
  update jobs set status = 'abierta', created_at = now()
   where id = job and client_id = auth.uid() and type = 'urgencia' and status = 'caducada';
  if not found then raise exception 'No se puede volver a lanzar'; end if;
end $$;

-- Cliente: convertir una urgencia caducada en solicitud normal a los 3 más adecuados
create or replace function public.urgencia_a_directa(job uuid) returns int
language plpgsql security definer set search_path = public as $$
begin
  if not mfa_ok() then raise exception 'Falta el código de verificación'; end if;
  update jobs set type = 'directa', status = 'pendiente', price = null, urgency = 'pronto'
   where id = job and client_id = auth.uid() and type = 'urgencia' and status = 'caducada';
  if not found then raise exception 'No se puede convertir'; end if;
  return send_offers(job);
end $$;

-- Cada 5 minutos: caducar y avisar
create or replace function public.expire_stale() returns void
language plpgsql security definer set search_path = public as $$
declare j record; o record;
begin
  -- Urgencias sin aceptar a los 30 min
  for j in update jobs set status = 'caducada'
            where type = 'urgencia' and status = 'abierta'
              and created_at < now() - make_interval(mins => urgencia_minutes())
            returning * loop
    perform notify_user(j.client_id, 'Tu urgencia no se ha cubierto',
      'Nadie ha podido aceptarla en ' || urgencia_minutes() || ' min. Puedes volver a lanzarla o pedir presupuesto normal.',
      '#/trabajo/' || j.id);
  end loop;

  -- Solicitudes sin respuesta a las 24 h
  for o in update job_offers set status = 'expirada', notified_expired = true, missed = true
            where status = 'pendiente' and created_at < now() - make_interval(hours => offer_hours())
            returning * loop
    perform notify_user(o.pro_id, 'Se te ha pasado una solicitud',
      'No respondiste en ' || offer_hours() || ' h. Si no respondes a tiempo, recibirás menos solicitudes.', '#/');
  end loop;
  for j in select distinct jb.* from jobs jb join job_offers jo on jo.job_id = jb.id
            where jb.type = 'directa' and jb.status = 'pendiente' and jo.notified_expired
              and not exists (select 1 from job_offers x where x.job_id = jb.id and x.status = 'pendiente') loop
    update job_offers set notified_expired = false where job_id = j.id;
    perform notify_user(j.client_id, 'Nadie ha respondido todavía',
      'Tu solicitud de ' || cat_name(j.category) || ' no ha tenido respuesta en ' || offer_hours() || ' h. Puedes enviarla a otros 3 profesionales.',
      '#/trabajo/' || j.id);
  end loop;
end $$;

do $$ begin
  perform cron.unschedule('manitas-caducar');
exception when others then null;
end $$;
select cron.schedule('manitas-caducar', '*/5 * * * *', 'select public.expire_stale()');

revoke execute on function public.expire_stale(), public.broadcast_urgencia(jobs), public.pro_busy(uuid), public.pro_missed(uuid) from public, anon, authenticated;
revoke execute on function public.reopen_urgencia(uuid), public.urgencia_a_directa(uuid), public.my_activity() from public, anon;
grant execute on function public.reopen_urgencia(uuid), public.urgencia_a_directa(uuid), public.my_activity() to authenticated;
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
-- 007: el profesional ve la dirección ANTES de aceptar (para decidir si va).
-- La ven: el cliente, el profesional asignado, los profesionales con la solicitud pendiente
-- y, en urgencias abiertas, los profesionales del oficio y zona de la urgencia.
create or replace function public.job_address_for(job uuid) returns text
language sql stable security definer set search_path = public as $$
  select a.address from job_address a join jobs j on j.id = a.job_id
   where a.job_id = job and public.mfa_ok()
     and (j.client_id = auth.uid()
          or (j.pro_id = auth.uid() and j.status in ('aceptado','terminado'))
          or (j.type = 'directa' and j.status = 'pendiente'
              and exists (select 1 from job_offers o where o.job_id = j.id and o.pro_id = auth.uid()
                           and o.status = 'pendiente' and o.created_at > now() - make_interval(hours => offer_hours())))
          or (j.type = 'urgencia' and j.status = 'abierta'
              and j.created_at > now() - make_interval(mins => urgencia_minutes())
              and exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'pro' and not p.blocked
                           and j.category = any(p.trades) and j.zone = any(p.zones)
                           and not blocked_between(p.id, j.client_id))))
$$;
revoke execute on function public.job_address_for(uuid) from public, anon;
grant execute on function public.job_address_for(uuid) to authenticated;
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
-- 009: la función de avisos (rapid-handler) entra con service_role y necesita leer/borrar push_subscriptions.
-- Este proyecto de Supabase no da permisos por defecto, así que se conceden aquí.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
-- 010: apellidos en el perfil
alter table public.profiles add column if not exists apellidos text not null default '' check (length(apellidos) <= 80);
grant select (apellidos) on public.profiles to authenticated, anon;
grant update (apellidos) on public.profiles to authenticated;

drop view if exists public.profiles_rated;
create view public.profiles_rated with (security_invoker = on) as
  select p.id, p.role, p.name, p.apellidos, p.zone, p.zones, p.town, p.trades, p.bio, p.photos, p.avatar, p.available,
         p.verif_status, p.created_at, r.rating, coalesce(r.reviews_count, 0) as reviews_count
  from public.profiles p
  left join (select to_id, avg(stars)::float as rating, count(*) as reviews_count
             from public.reviews group by to_id) r on r.to_id = p.id;
grant select on public.profiles_rated to authenticated, anon;
-- 011: si el usuario cambia su email (y lo confirma), se actualiza también en su perfil
create or replace function public.sync_user_email() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end $$;
drop trigger if exists on_auth_user_email on auth.users;
create trigger on_auth_user_email after update of email on auth.users
  for each row when (old.email is distinct from new.email) execute function public.sync_user_email();
-- 012: las zonas pasan a ser capitales de provincia. Todo lo que había (zonas de Madrid) pasa a "Madrid".
update public.profiles
   set zones = array(select distinct case when z in ('Madrid capital','Zona Norte','Zona Este','Zona Sur','Zona Sureste','Zona Oeste','Sierra') then 'Madrid' else z end
                     from unnest(zones) z),
       zone = case when zone in ('Madrid capital','Zona Norte','Zona Este','Zona Sur','Zona Sureste','Zona Oeste','Sierra') then 'Madrid' else zone end,
       town = case when role = 'pro' then '' else town end;
update public.jobs
   set zone = 'Madrid'
 where zone in ('Madrid capital','Zona Norte','Zona Este','Zona Sur','Zona Sureste','Zona Oeste','Sierra');
-- 013: dirección habitual del cliente en su perfil (privada: solo la ve él, a través de my_profile)
alter table public.profiles add column if not exists direccion jsonb;
grant update (direccion) on public.profiles to authenticated;
-- 014: plazos. Si el cliente elige "En 24-48 h" o "Esta semana", el profesional que acepta se compromete a ir en ese plazo.
-- Si el cliente indica que no fue, el profesional pasa al final de la cola durante 60 días.
-- "Sin prisa" no tiene plazo y se envía de golpe a 6 profesionales en vez de 3.

alter table public.jobs add column if not exists cumplido boolean;
alter table public.jobs add column if not exists plazo_avisado boolean not null default false;

create or replace function public.plazo_de(u text) returns interval language sql immutable as $$
  select case u when 'pronto' then interval '48 hours' when 'semana' then interval '7 days' else null end $$;

-- Veces que un profesional no cumplió el plazo (últimos 60 días)
create or replace function public.pro_incumplidos(uid uuid) returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from jobs where pro_id = uid and cumplido = false and accepted_at > now() - interval '60 days'
$$;

create or replace function public.my_activity() returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'sin_responder', pro_missed(auth.uid()),
    'incumplidos', pro_incumplidos(auth.uid()),
    'respondidas', (select count(*) from job_offers where pro_id = auth.uid() and responded_at is not null
                      and created_at > now() - interval '30 days'))
  where mfa_ok()
$$;

-- Envío: sin prisa a 6, el resto a 3. Al final de la cola: quien deja solicitudes sin responder o no cumple plazos.
create or replace function public.send_offers(job uuid, target uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare j jobs; r int; n int;
begin
  if not mfa_ok() then raise exception 'Falta el código de verificación'; end if;
  select * into j from jobs where id = job;
  if j.id is null or j.client_id <> auth.uid() then raise exception 'No permitido'; end if;
  if j.type <> 'directa' or j.status <> 'pendiente' then raise exception 'Esta solicitud ya no está abierta'; end if;
  if exists (select 1 from job_offers where job_id = job and status = 'pendiente'
             and created_at > now() - make_interval(hours => offer_hours())) then
    raise exception 'Espera a que respondan los profesionales a los que ya se ha enviado';
  end if;
  update job_offers set status = 'expirada', missed = true where job_id = job and status = 'pendiente';
  select coalesce(max(round), 0) + 1 into r from job_offers where job_id = job;

  insert into job_offers (job_id, pro_id, round)
  select job, p.id, r from profiles p
   left join (select to_id, avg(stars) as rating from reviews group by to_id) rv on rv.to_id = p.id
   where p.role = 'pro' and not p.blocked and p.id <> auth.uid()
     and (target is null or p.id = target)
     and (target is not null or (j.category = any(p.trades) and j.zone = any(p.zones)))
     and not exists (select 1 from job_offers o where o.job_id = job and o.pro_id = p.id)
     and not blocked_between(auth.uid(), p.id)
   order by (pro_missed(p.id) >= 3 or pro_incumplidos(p.id) > 0) asc, pro_busy(p.id) asc,
            coalesce(lower(p.town) = lower(j.town), false) desc,
            (p.verif_status = 'verificado') desc, pro_incumplidos(p.id) asc, pro_missed(p.id) asc,
            rv.rating desc nulls last, random()
   limit case when target is not null then 1 when j.urgency = 'flexible' then 6 else 3 end;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No quedan más profesionales disponibles para este trabajo en tu provincia'; end if;
  return n;
end $$;

-- Si el cliente marca "terminado" dentro del plazo, cuenta como cumplido
create or replace function public.trg_job_plazo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'terminado' and old.status <> 'terminado' and new.cumplido is null
     and plazo_de(new.urgency) is not null and new.accepted_at is not null
     and now() <= new.accepted_at + plazo_de(new.urgency) then
    new.cumplido := true;
  end if;
  return new;
end $$;
drop trigger if exists job_plazo on public.jobs;
create trigger job_plazo before update on public.jobs for each row execute function public.trg_job_plazo();

-- El cliente responde si el profesional fue en el plazo
create or replace function public.marcar_cumplido(job uuid, ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare j jobs;
begin
  if not mfa_ok() then raise exception 'Falta el código de verificación'; end if;
  select * into j from jobs where id = job and client_id = auth.uid();
  if j.id is null or j.pro_id is null or j.status not in ('aceptado','terminado')
     or plazo_de(j.urgency) is null or j.cumplido is not null then raise exception 'No se puede marcar'; end if;
  if not ok and now() < j.accepted_at + plazo_de(j.urgency) then raise exception 'Todavía está dentro del plazo'; end if;
  update jobs set cumplido = ok where id = job;
  if not ok then
    perform notify_user(j.pro_id, 'Plazo no cumplido',
      'El cliente indica que no fuiste en el plazo acordado (' || cat_name(j.category) || '). Durante 60 días recibirás las solicitudes después que los demás.',
      '#/trabajo/' || j.id);
  end if;
end $$;

-- Cada 5 min: al vencer el plazo sin terminar, preguntar al cliente
create or replace function public.check_plazos() returns void
language plpgsql security definer set search_path = public as $$
declare j record;
begin
  for j in update jobs set plazo_avisado = true
            where status = 'aceptado' and cumplido is null and not plazo_avisado
              and plazo_de(urgency) is not null and accepted_at + plazo_de(urgency) < now()
            returning * loop
    perform notify_user(j.client_id, '¿Vino el profesional?',
      'Se ha cumplido el plazo de tu solicitud de ' || cat_name(j.category) || '. Cuéntanos si el profesional fue a tiempo.',
      '#/trabajo/' || j.id);
  end loop;
end $$;
do $$ begin perform cron.unschedule('manitas-plazos'); exception when others then null; end $$;
select cron.schedule('manitas-plazos', '*/5 * * * *', 'select public.check_plazos()');

revoke execute on function public.pro_incumplidos(uuid), public.check_plazos() from public, anon, authenticated;
revoke execute on function public.marcar_cumplido(uuid, boolean), public.my_activity() from public, anon;
grant execute on function public.marcar_cumplido(uuid, boolean), public.my_activity() to authenticated;
-- 015: cliente ausente. El profesional que fue a la dirección y el cliente no estaba lo indica en el trabajo.
-- El cliente puede negarlo (pasa al administrador y no cuenta). Las ausencias se muestran a los profesionales
-- y con 2 o más en 90 días el cliente no puede pedir urgencias.

alter table public.jobs add column if not exists ausencia text check (ausencia in ('reportada','disputada'));
alter table public.jobs add column if not exists ausencia_at timestamptz;

create or replace function public.client_ausencias(uid uuid) returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from jobs where client_id = uid and ausencia = 'reportada' and ausencia_at > now() - interval '90 days'
$$;

-- Para el profesional que ve un trabajo: ausencias recientes de ese cliente
create or replace function public.ausencias_cliente(job uuid) returns int
language sql stable security definer set search_path = public as $$
  select client_ausencias(j.client_id) from jobs j
   where j.id = job and mfa_ok()
     and (j.pro_id = auth.uid() or has_offer(j.id) or j.client_id = auth.uid()
          or (j.type = 'urgencia' and j.status = 'abierta' and is_pro()))
$$;

create or replace function public.reportar_ausencia(job uuid) returns void
language plpgsql security definer set search_path = public as $$
declare j jobs;
begin
  if not mfa_ok() then raise exception 'Falta el código de verificación'; end if;
  select * into j from jobs where id = job and pro_id = auth.uid() and status = 'aceptado';
  if j.id is null or j.ausencia is not null then raise exception 'No se puede indicar'; end if;
  -- El profesional fue: si había plazo y estaba dentro, cuenta como cumplido
  update jobs set ausencia = 'reportada', ausencia_at = now(),
         cumplido = case when cumplido is null and plazo_de(urgency) is not null and now() <= accepted_at + plazo_de(urgency) then true else cumplido end
   where id = job;
  perform notify_user(j.client_id, 'El profesional fue y no estabas',
    'Indica que fue a tu dirección para el trabajo de ' || cat_name(j.category) || ' y no había nadie. Si no es así, ábrelo y pulsa «Sí estaba».',
    '#/trabajo/' || j.id);
end $$;

create or replace function public.disputar_ausencia(job uuid) returns void
language plpgsql security definer set search_path = public as $$
declare j jobs;
begin
  if not mfa_ok() then raise exception 'Falta el código de verificación'; end if;
  select * into j from jobs where id = job and client_id = auth.uid() and ausencia = 'reportada';
  if j.id is null then raise exception 'No se puede'; end if;
  if j.ausencia_at < now() - interval '7 days' then raise exception 'Ha pasado el plazo para negarlo'; end if;
  update jobs set ausencia = 'disputada', cumplido = null where id = job;
  insert into reports (reporter_id, target_id, job_id, reason)
  values (auth.uid(), j.pro_id, j.id, 'Ausencia negada: el profesional indicó que el cliente no estaba y el cliente dice que sí estaba.');
end $$;

-- Con 2 o más ausencias recientes, no se pueden pedir urgencias
create or replace function public.trg_job_ausencias() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.type = 'urgencia' and client_ausencias(new.client_id) >= 2 then
    raise exception 'Por no estar en casa en visitas anteriores, durante un tiempo no puedes pedir urgencias. Puedes pedir presupuesto normal.';
  end if;
  return new;
end $$;
drop trigger if exists job_ausencias on public.jobs;
create trigger job_ausencias before insert on public.jobs for each row execute function public.trg_job_ausencias();

create or replace function public.my_activity() returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'sin_responder', pro_missed(auth.uid()),
    'incumplidos', pro_incumplidos(auth.uid()),
    'ausencias', client_ausencias(auth.uid()),
    'respondidas', (select count(*) from job_offers where pro_id = auth.uid() and responded_at is not null
                      and created_at > now() - interval '30 days'))
  where mfa_ok()
$$;

revoke execute on function public.client_ausencias(uuid) from public, anon, authenticated;
revoke execute on function public.ausencias_cliente(uuid), public.reportar_ausencia(uuid), public.disputar_ausencia(uuid), public.my_activity() from public, anon;
grant execute on function public.ausencias_cliente(uuid), public.reportar_ausencia(uuid), public.disputar_ausencia(uuid), public.my_activity() to authenticated;
-- 016: aviso al cliente para marcar el trabajo como terminado cuando pasa el tiempo elegido.
-- Urgencia: 6 h tras aceptar. En 24-48 h: 48 h. Esta semana y Sin prisa: 7 días.
create or replace function public.aviso_de(t text, u text) returns interval language sql immutable as $$
  select case when t = 'urgencia' then interval '6 hours'
              when u = 'pronto' then interval '48 hours'
              else interval '7 days' end $$;

create or replace function public.check_plazos() returns void
language plpgsql security definer set search_path = public as $$
declare j record;
begin
  for j in update jobs set plazo_avisado = true
            where status = 'aceptado' and not plazo_avisado and accepted_at is not null
              and accepted_at + aviso_de(type, urgency) < now()
            returning * loop
    perform notify_user(j.client_id, '¿Está terminado el trabajo?',
      'Tu trabajo de ' || cat_name(j.category) || ' sigue abierto. Si ya está hecho, márcalo como terminado y valora al profesional'
        || case when plazo_de(j.urgency) is not null then '. Si no fue en el plazo, indícalo.' else '.' end,
      '#/trabajo/' || j.id);
  end loop;
end $$;
revoke execute on function public.check_plazos() from public, anon, authenticated;
-- 017: mensajes sin leer. Se avisa en la pantalla de inicio y en la pestaña Trabajos.
create table if not exists public.chat_reads (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  job_id uuid not null references public.jobs on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (user_id, job_id)
);
alter table public.chat_reads enable row level security;
drop policy if exists "mis lecturas" on public.chat_reads;
create policy "mis lecturas" on public.chat_reads for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.chat_reads from anon, authenticated;
grant select on public.chat_reads to authenticated;

-- Lo ya enviado hasta hoy cuenta como leído (para no llenar de avisos al estrenar la función)
insert into public.chat_reads (user_id, job_id, last_read_at)
select u, id, now() from (select id, client_id u from jobs union select id, pro_id from jobs where pro_id is not null) x
on conflict do nothing;

create or replace function public.marcar_leido(job uuid) returns void
language sql security definer set search_path = public as $$
  insert into chat_reads (user_id, job_id, last_read_at)
  select auth.uid(), job, now() where is_party(job) and mfa_ok()
  on conflict (user_id, job_id) do update set last_read_at = now()
$$;

create or replace function public.mis_no_leidos()
returns table (job_id uuid, category text, otro text, n int, ultimo text, ultimo_at timestamptz)
language sql stable security definer set search_path = public as $$
  select j.id, j.category, p.name, count(*)::int,
         (array_agg(coalesce(nullif(m.text, ''), '📷 Foto') order by m.created_at desc))[1], max(m.created_at)
    from jobs j
    join messages m on m.job_id = j.id and m.sender_id <> auth.uid()
    left join chat_reads r on r.job_id = j.id and r.user_id = auth.uid()
    left join profiles p on p.id = m.sender_id
   where (j.client_id = auth.uid() or j.pro_id = auth.uid()) and mfa_ok()
     and m.created_at > coalesce(r.last_read_at, '-infinity'::timestamptz)
   group by j.id, j.category, p.name
   order by max(m.created_at) desc
$$;

revoke execute on function public.marcar_leido(uuid), public.mis_no_leidos() from public, anon;
grant execute on function public.marcar_leido(uuid), public.mis_no_leidos() to authenticated;
-- 018: textos del aviso al profesional sin mencionar días de penalización (el sistema la quita solo)
-- El cliente responde si el profesional fue en el plazo
create or replace function public.marcar_cumplido(job uuid, ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare j jobs;
begin
  if not mfa_ok() then raise exception 'Falta el código de verificación'; end if;
  select * into j from jobs where id = job and client_id = auth.uid();
  if j.id is null or j.pro_id is null or j.status not in ('aceptado','terminado')
     or plazo_de(j.urgency) is null or j.cumplido is not null then raise exception 'No se puede marcar'; end if;
  if not ok and now() < j.accepted_at + plazo_de(j.urgency) then raise exception 'Todavía está dentro del plazo'; end if;
  update jobs set cumplido = ok where id = job;
  if not ok then
    perform notify_user(j.pro_id, 'Horario no cumplido',
      'El cliente indica que no fuiste en el horario acordado (' || cat_name(j.category) || '). Por eso recibirás las solicitudes después que los demás profesionales.',
      '#/trabajo/' || j.id);
  end if;
end $$;


create or replace function public.check_plazos() returns void
language plpgsql security definer set search_path = public as $$
declare j record;
begin
  for j in update jobs set plazo_avisado = true
            where status = 'aceptado' and not plazo_avisado and accepted_at is not null
              and accepted_at + aviso_de(type, urgency) < now()
            returning * loop
    perform notify_user(j.client_id, '¿Está terminado el trabajo?',
      'Tu trabajo de ' || cat_name(j.category) || ' sigue abierto. Si ya está hecho, márcalo como terminado y valora al profesional'
        || case when plazo_de(j.urgency) is not null then '. Si no fue en el horario acordado, indícalo.' else '.' end,
      '#/trabajo/' || j.id);
  end loop;
end $$;
revoke execute on function public.check_plazos() from public, anon, authenticated;

-- 019_seguridad.sql — Revisión de seguridad (dic 2026)
-- Se puede ejecutar varias veces sin problema.

-- ─── 1. Precio y campos internos de los trabajos ───
-- Antes el cliente podía mandar cualquier precio de urgencia o marcar campos internos
-- (cumplido, ausencia…) al crear la solicitud. Ahora solo puede rellenar los campos del formulario
-- y el precio lo pone siempre la base de datos.
create or replace function public.precio_urgencia(cat text) returns numeric
language sql immutable as $$ select 150::numeric $$;

revoke insert on public.jobs from authenticated;
grant insert (category, description, photos, zone, town, urgency, type, status, price, disponible, client_id, pro_id)
  on public.jobs to authenticated;

-- Dirección de las fotos subidas a nuestro almacenamiento (impide meter enlaces externos o fotos de otros)
create or replace function public.url_foto_ok(u text, dueno uuid) returns boolean
language sql immutable as $$
  select u is null or u = '' or u like 'https://mdbwgdgynizpzkqkbgqq.supabase.co/storage/v1/object/public/fotos/'
                                     || coalesce(dueno::text, '') || '/%'
$$;
create or replace function public.fotos_ok(us text[], dueno uuid) returns boolean
language sql immutable as $$
  select coalesce(array_length(us, 1), 0) <= 12 and coalesce(bool_and(public.url_foto_ok(x, dueno)), true)
    from unnest(coalesce(us, '{}')) x
$$;

create or replace function public.trg_job_seguridad() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  -- Valores que nunca decide el cliente
  new.price := case when new.type = 'urgencia' then precio_urgencia(new.category) else null end;
  new.urgency := case when new.type = 'urgencia' then 'urgente'
                      when new.urgency in ('pronto','semana','flexible') then new.urgency else 'semana' end;
  new.cumplido := null; new.ausencia := null; new.ausencia_at := null; new.plazo_avisado := false;
  new.accepted_at := null; new.finished_at := null; new.created_at := now();
  if uid is null then return new; end if;  -- tareas internas

  if not fotos_ok(new.photos, uid) then raise exception 'Foto no válida'; end if;
  -- Límites contra el abuso
  if (select count(*) from jobs where client_id = uid and status in ('pendiente','abierta')) >= 5 then
    raise exception 'Tienes demasiadas solicitudes abiertas. Espera a que respondan o cancela alguna.'; end if;
  if (select count(*) from jobs where client_id = uid and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'Has hecho muchas solicitudes hoy. Inténtalo mañana.'; end if;
  if new.type = 'urgencia' then
    if exists (select 1 from jobs where client_id = uid and type = 'urgencia' and status = 'abierta') then
      raise exception 'Ya tienes una urgencia abierta.'; end if;
    if (select count(*) from jobs where client_id = uid and type = 'urgencia' and created_at > now() - interval '24 hours') >= 3 then
      raise exception 'Has pedido muchas urgencias hoy.'; end if;
  end if;
  return new;
end $$;
drop trigger if exists job_seguridad on public.jobs;
create trigger job_seguridad before insert on public.jobs for each row execute function public.trg_job_seguridad();

-- Volver a lanzar urgencias caducadas también tiene límite
create or replace function public.trg_job_relanzar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and old.type = 'urgencia' and old.status = 'caducada' and new.status = 'abierta'
     and (select count(*) from jobs where client_id = old.client_id and type = 'urgencia'
           and created_at > now() - interval '24 hours') >= 3 then
    raise exception 'Has lanzado muchas urgencias hoy.';
  end if;
  return new;
end $$;
drop trigger if exists job_relanzar on public.jobs;
create trigger job_relanzar before update on public.jobs for each row execute function public.trg_job_relanzar();

-- ─── 2. Mensajes, presupuestos, denuncias: límites y fotos ───
create or replace function public.trg_limites() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return new; end if;
  if tg_table_name = 'messages' then
    if not url_foto_ok(new.photo, uid) then raise exception 'Foto no válida'; end if;
    if (select count(*) from messages where sender_id = uid and created_at > now() - interval '1 minute') >= 20 then
      raise exception 'Vas muy rápido. Espera un momento.'; end if;
    if (select count(*) from messages where sender_id = uid and created_at > now() - interval '24 hours') >= 500 then
      raise exception 'Has enviado demasiados mensajes hoy.'; end if;
  elsif tg_table_name = 'reports' then
    if (select count(*) from reports where reporter_id = uid and created_at > now() - interval '24 hours') >= 10 then
      raise exception 'Has enviado muchas denuncias hoy.'; end if;
  elsif tg_table_name = 'quotes' then
    if (select count(*) from quotes where pro_id = uid and job_id = new.job_id) >= 10 then
      raise exception 'Demasiados presupuestos para este trabajo.'; end if;
  elsif tg_table_name = 'push_subscriptions' then
    -- Solo servicios de avisos reales (Google, Mozilla, Apple, Microsoft)
    if new.endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/' then
      raise exception 'Suscripción no válida'; end if;
    if tg_op = 'INSERT' and (select count(*) from push_subscriptions where user_id = uid) >= 10 then
      delete from push_subscriptions where endpoint in
        (select endpoint from push_subscriptions where user_id = uid order by created_at limit 1);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists limites on public.messages;
create trigger limites before insert on public.messages for each row execute function public.trg_limites();
drop trigger if exists limites on public.reports;
create trigger limites before insert on public.reports for each row execute function public.trg_limites();
drop trigger if exists limites on public.quotes;
create trigger limites before insert on public.quotes for each row execute function public.trg_limites();
drop trigger if exists limites on public.push_subscriptions;
create trigger limites before insert or update on public.push_subscriptions for each row execute function public.trg_limites();

-- Perfil: fotos y avatar solo de nuestro almacenamiento
create or replace function public.trg_perfil_fotos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and (not fotos_ok(new.photos, new.id) or not url_foto_ok(new.avatar, new.id)) then
    raise exception 'Foto no válida'; end if;
  return new;
end $$;
drop trigger if exists perfil_fotos on public.profiles;
create trigger perfil_fotos before update of photos, avatar on public.profiles for each row execute function public.trg_perfil_fotos();

-- ─── 3. Longitud máxima de los textos (solo afecta a lo nuevo) ───
do $$
declare c record;
begin
  for c in select * from (values
    ('jobs', 'jobs_desc_len', 'length(description) <= 3000 and length(coalesce(disponible, '''')) <= 300 and length(coalesce(town, '''')) <= 100'),
    ('messages', 'messages_text_len', 'length(coalesce(text, '''')) <= 3000'),
    ('reviews', 'reviews_comment_len', 'length(coalesce(comment, '''')) <= 1000'),
    ('reports', 'reports_reason_len', 'length(coalesce(reason, '''')) <= 2000'),
    ('quotes', 'quotes_len', 'length(coalesce(notes, '''')) <= 3000 and amount <= 1000000'),
    ('profiles', 'profiles_len', 'length(coalesce(name, '''')) <= 80 and length(coalesce(bio, '''')) <= 2000 and length(coalesce(phone, '''')) <= 25 and coalesce(array_length(trades, 1), 0) <= 30 and coalesce(array_length(zones, 1), 0) <= 60')
  ) v(t, n, chk) loop
    if not exists (select 1 from pg_constraint where conname = c.n) then
      execute format('alter table public.%I add constraint %I check (%s) not valid', c.t, c.n, c.chk);
    end if;
  end loop;
end $$;

-- ─── 4. Administrador: solo con el email confirmado de la cuenta ───
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins a join auth.users u on lower(u.email) = lower(a.email)
                  where u.id = auth.uid() and u.email_confirmed_at is not null)
$$;

-- ─── 5. Funciones: nadie sin cuenta puede ejecutarlas ───
-- Se mantienen exactamente los permisos que ya tenían los usuarios con cuenta.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
              and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    if has_function_privilege('authenticated', f.sig, 'execute') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
    execute format('grant execute on function %s to service_role', f.sig);
    execute format('revoke execute on function %s from public, anon', f.sig);
  end loop;
end $$;
-- Funciones internas que no debe llamar nadie desde la app
revoke execute on function public.blocked_between(uuid, uuid) from authenticated;
revoke execute on function public.trg_job_seguridad(), public.trg_job_relanzar(), public.trg_limites(),
  public.trg_perfil_fotos() from authenticated;

-- ─── 6. Almacenamiento: tamaño y tipo de archivo ───
do $$ begin
  update storage.buckets set file_size_limit = 5242880,
         allowed_mime_types = array['image/jpeg','image/png','image/webp']
   where id = 'fotos';
  update storage.buckets set file_size_limit = 10485760,
         allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf']
   where id = 'documentos';
exception when others then
  raise notice 'No se pudieron poner los límites de archivos (%). Ponlos en Storage › bucket › Edit.', sqlerrm;
end $$;

-- 020_direccion_verificados.sql — Antes de aceptar, la dirección completa solo la ven los profesionales verificados.
-- Los demás ven calle, código postal y localidad (sin número, piso ni puerta). Tras aceptar, todos la ven completa.
alter table public.job_address add column if not exists aprox text check (length(aprox) <= 200);

-- Trabajos ya creados: se quita el número de la calle y el piso
update public.job_address
   set aprox = trim(regexp_replace(split_part(address, ',', 1), '\s+\S*\d\S*$', ''))
               || ', ' || trim(regexp_replace(address, '^.*,', ''))
 where aprox is null and address like '%,%';

create or replace function public.job_address_for(job uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when j.client_id = auth.uid() or (j.pro_id = auth.uid() and j.status in ('aceptado','terminado'))
      then a.address
    when (exists (select 1 from profiles p where p.id = auth.uid() and p.verif_status = 'verificado'))
      then a.address
    else coalesce(nullif(a.aprox, ''), nullif(j.town, ''), j.zone)
  end
  from job_address a join jobs j on j.id = a.job_id
   where a.job_id = job and public.mfa_ok()
     and (j.client_id = auth.uid()
          or (j.pro_id = auth.uid() and j.status in ('aceptado','terminado'))
          or (j.type = 'directa' and j.status = 'pendiente'
              and exists (select 1 from job_offers o where o.job_id = j.id and o.pro_id = auth.uid()
                           and o.status = 'pendiente' and o.created_at > now() - make_interval(hours => offer_hours())))
          or (j.type = 'urgencia' and j.status = 'abierta'
              and j.created_at > now() - make_interval(mins => urgencia_minutes())
              and exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'pro' and not p.blocked
                           and j.category = any(p.trades) and j.zone = any(p.zones)
                           and not blocked_between(p.id, j.client_id))))
$$;
revoke execute on function public.job_address_for(uuid) from public, anon;
grant execute on function public.job_address_for(uuid) to authenticated, service_role;

-- 021_invitaciones.sql — Invitar con código o QR.
-- Premios (solo para profesionales que invitan):
--   · Invitado profesional, cuando se verifica como autónomo: +30 días de prioridad y +1 mes gratis.
--   · Invitado cliente, cuando termina su primer trabajo: +7 días de prioridad (máx. 5 premios de este tipo cada 30 días).
-- Prioridad acumulada como máximo 90 días; meses gratis como máximo 12 (se aplicarán si algún día hay cuota).
-- Se puede ejecutar varias veces.

alter table public.profiles add column if not exists ref_code text unique;
alter table public.profiles add column if not exists referred_by uuid references public.profiles on delete set null;
alter table public.profiles add column if not exists ref_premiado boolean not null default false;
alter table public.profiles add column if not exists prioridad_hasta timestamptz;
alter table public.profiles add column if not exists meses_gratis int not null default 0;

create table if not exists public.ref_premios (
  id bigserial primary key,
  pro_id uuid not null references public.profiles on delete cascade,
  invitado_id uuid references public.profiles on delete set null,
  tipo text not null check (tipo in ('profesional','cliente')),
  dias int not null, meses int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.ref_premios enable row level security;
revoke all on public.ref_premios from anon, authenticated;
revoke all on sequence public.ref_premios_id_seq from anon, authenticated;

-- Código legible: 4 letras del nombre + 4 cifras (p. ej. JAVI-4821)
create or replace function public.nuevo_ref_code(nombre text) returns text
language plpgsql volatile set search_path = public as $$
declare base text; c text; i int := 0;
begin
  base := upper(regexp_replace(translate(coalesce(nombre, ''), 'áéíóúüñÁÉÍÓÚÜÑçÇ', 'aeiouunAEIOUUNcC'), '[^A-Za-z]', '', 'g'));
  base := rpad(left(coalesce(nullif(base, ''), 'SOCO'), 4), 4, 'X');
  loop
    c := base || '-' || lpad((floor(random() * 10000))::int::text, 4, '0');
    exit when not exists (select 1 from profiles where ref_code = c) or i > 20;
    i := i + 1;
  end loop;
  return c;
end $$;

update public.profiles set ref_code = public.nuevo_ref_code(name) where ref_code is null;

-- Alta de usuario: guarda el código propio y quién le invitó
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv uuid;
begin
  select id into inv from public.profiles
   where ref_code = upper(trim(coalesce(new.raw_user_meta_data->>'ref', ''))) and id <> new.id;
  insert into public.profiles (id, role, name, email, zone, zones, town, available, ref_code, referred_by)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'role','cliente'),
          coalesce(new.raw_user_meta_data->>'name',''),
          new.email,
          coalesce(new.raw_user_meta_data->>'zone',''),
          case when coalesce(new.raw_user_meta_data->>'zone','') = '' then '{}'::text[] else array[new.raw_user_meta_data->>'zone'] end,
          coalesce(new.raw_user_meta_data->>'town',''),
          coalesce(new.raw_user_meta_data->>'role','cliente') = 'pro',
          public.nuevo_ref_code(new.raw_user_meta_data->>'name'),
          inv)
  on conflict (id) do nothing;
  return new;
end $$;

-- Dar el premio al profesional que invitó (una sola vez por invitado)
drop function if exists public.dar_premio_ref(uuid, text);
create or replace function public.dar_premio_ref(invitado uuid, p_tipo text) returns void
language plpgsql security definer set search_path = public as $$
declare p profiles; dias int; meses int;
begin
  select * into p from profiles where id = (select referred_by from profiles where id = invitado and not ref_premiado);
  if p.id is null or p.role <> 'pro' or p.blocked then return; end if;
  if p_tipo = 'cliente' and (select count(*) from ref_premios where pro_id = p.id and tipo = 'cliente'
                            and created_at > now() - interval '30 days') >= 5 then return; end if;
  dias := case when p_tipo = 'profesional' then 30 else 7 end;
  meses := case when p_tipo = 'profesional' then 1 else 0 end;
  update profiles set ref_premiado = true where id = invitado;
  update profiles set
    prioridad_hasta = least(greatest(coalesce(prioridad_hasta, now()), now()) + make_interval(days => dias), now() + interval '90 days'),
    meses_gratis = least(meses_gratis + meses, 12)
   where id = p.id;
  insert into ref_premios (pro_id, invitado_id, tipo, dias, meses) values (p.id, invitado, p_tipo, dias, meses);
  perform notify_user(p.id, 'Premio por invitar 🎁',
    case when p_tipo = 'profesional'
         then 'Un profesional que invitaste ya está verificado: +30 días de prioridad y +1 mes gratis.'
         else 'Un cliente que invitaste ha terminado su primer trabajo: +7 días de prioridad.' end,
    '#/perfil');
end $$;

create or replace function public.trg_ref_verificado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.verif_status = 'verificado' and old.verif_status is distinct from 'verificado'
     and new.role = 'pro' and new.referred_by is not null and not new.ref_premiado then
    perform dar_premio_ref(new.id, 'profesional');
  end if;
  return new;
end $$;
drop trigger if exists ref_verificado on public.profiles;
create trigger ref_verificado after update of verif_status on public.profiles
  for each row execute function public.trg_ref_verificado();

create or replace function public.trg_ref_trabajo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'terminado' and old.status is distinct from 'terminado' then
    if exists (select 1 from profiles where id = new.client_id and role = 'cliente'
                and referred_by is not null and not ref_premiado) then
      perform dar_premio_ref(new.client_id, 'cliente');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists ref_trabajo on public.jobs;
create trigger ref_trabajo after update of status on public.jobs
  for each row execute function public.trg_ref_trabajo();

-- Mis invitaciones (para la tarjeta del perfil)
create or replace function public.mis_invitaciones() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'code', p.ref_code,
    'invitados', (select count(*) from profiles x where x.referred_by = p.id),
    'premiados', (select count(*) from ref_premios r where r.pro_id = p.id),
    'prioridad_hasta', case when p.prioridad_hasta > now() then p.prioridad_hasta end,
    'meses_gratis', p.meses_gratis)
  from profiles p where p.id = auth.uid() and mfa_ok()
$$;

-- Comprobar un código antes de registrarse (solo dice si existe y el nombre de pila)
create or replace function public.ref_info(code text) returns text
language sql stable security definer set search_path = public as $$
  select split_part(name, ' ', 1) from profiles where ref_code = upper(trim(code)) and not blocked
$$;

-- Prioridad en el reparto de solicitudes: tras las penalizaciones y la disponibilidad
create or replace function public.send_offers(job uuid, target uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare j jobs; r int; n int;
begin
  if not mfa_ok() then raise exception 'Falta el código de verificación'; end if;
  select * into j from jobs where id = job;
  if j.id is null or j.client_id <> auth.uid() then raise exception 'No permitido'; end if;
  if j.type <> 'directa' or j.status <> 'pendiente' then raise exception 'Esta solicitud ya no está abierta'; end if;
  if exists (select 1 from job_offers where job_id = job and status = 'pendiente'
             and created_at > now() - make_interval(hours => offer_hours())) then
    raise exception 'Espera a que respondan los profesionales a los que ya se ha enviado';
  end if;
  update job_offers set status = 'expirada', missed = true where job_id = job and status = 'pendiente';
  select coalesce(max(round), 0) + 1 into r from job_offers where job_id = job;

  insert into job_offers (job_id, pro_id, round)
  select job, p.id, r from profiles p
   left join (select to_id, avg(stars) as rating from reviews group by to_id) rv on rv.to_id = p.id
   where p.role = 'pro' and not p.blocked and p.id <> auth.uid()
     and (target is null or p.id = target)
     and (target is not null or (j.category = any(p.trades) and j.zone = any(p.zones)))
     and not exists (select 1 from job_offers o where o.job_id = job and o.pro_id = p.id)
     and not blocked_between(auth.uid(), p.id)
   order by (pro_missed(p.id) >= 3 or pro_incumplidos(p.id) > 0) asc, pro_busy(p.id) asc,
            coalesce(p.prioridad_hasta > now(), false) desc,
            coalesce(lower(p.town) = lower(j.town), false) desc,
            (p.verif_status = 'verificado') desc, pro_incumplidos(p.id) asc, pro_missed(p.id) asc,
            rv.rating desc nulls last, random()
   limit case when target is not null then 1 when j.urgency = 'flexible' then 6 else 3 end;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No quedan más profesionales disponibles para este trabajo en tu provincia'; end if;
  return n;
end $$;

-- Permisos: solo las funciones de la app para usuarios; ref_info también sin cuenta (pantalla de registro)
revoke execute on function public.nuevo_ref_code(text), public.dar_premio_ref(uuid, text),
  public.trg_ref_verificado(), public.trg_ref_trabajo(), public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.mis_invitaciones(), public.ref_info(text) from public;
grant execute on function public.mis_invitaciones() to authenticated;
grant execute on function public.ref_info(text) to anon, authenticated;
