-- 013: dirección habitual del cliente en su perfil (privada: solo la ve él, a través de my_profile)
alter table public.profiles add column if not exists direccion jsonb;
grant update (direccion) on public.profiles to authenticated;
