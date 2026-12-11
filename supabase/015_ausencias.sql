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
