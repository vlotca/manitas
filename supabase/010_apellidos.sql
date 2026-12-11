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
