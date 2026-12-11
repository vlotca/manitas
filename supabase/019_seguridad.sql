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
