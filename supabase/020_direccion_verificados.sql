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
