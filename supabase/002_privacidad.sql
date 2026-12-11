-- Manitas 002: privacidad de teléfono/email y borrar cuenta. Se puede ejecutar varias veces.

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
