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
