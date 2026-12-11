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
