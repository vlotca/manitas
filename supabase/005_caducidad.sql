-- Manitas 005: caducidad (urgencias 30 min, solicitudes 24 h), aviso a profesionales que no responden
-- y reparto: quien ya tiene algo pendiente o una urgencia en marcha recibe lo nuevo después que los demás.
-- Se puede ejecutar varias veces.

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
