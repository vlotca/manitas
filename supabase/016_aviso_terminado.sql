-- 016: aviso al cliente para marcar el trabajo como terminado cuando pasa el tiempo elegido.
-- Urgencia: 6 h tras aceptar. En 24-48 h: 48 h. Esta semana y Sin prisa: 7 días.
create or replace function public.aviso_de(t text, u text) returns interval language sql immutable as $$
  select case when t = 'urgencia' then interval '6 hours'
              when u = 'pronto' then interval '48 hours'
              else interval '7 days' end $$;

create or replace function public.check_plazos() returns void
language plpgsql security definer set search_path = public as $$
declare j record;
begin
  for j in update jobs set plazo_avisado = true
            where status = 'aceptado' and not plazo_avisado and accepted_at is not null
              and accepted_at + aviso_de(type, urgency) < now()
            returning * loop
    perform notify_user(j.client_id, '¿Está terminado el trabajo?',
      'Tu trabajo de ' || cat_name(j.category) || ' sigue abierto. Si ya está hecho, márcalo como terminado y valora al profesional'
        || case when plazo_de(j.urgency) is not null then '. Si no fue en el plazo, indícalo.' else '.' end,
      '#/trabajo/' || j.id);
  end loop;
end $$;
revoke execute on function public.check_plazos() from public, anon, authenticated;
