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
