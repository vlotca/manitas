-- 018: textos del aviso al profesional sin mencionar días de penalización (el sistema la quita solo)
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
    perform notify_user(j.pro_id, 'Horario no cumplido',
      'El cliente indica que no fuiste en el horario acordado (' || cat_name(j.category) || '). Por eso recibirás las solicitudes después que los demás profesionales.',
      '#/trabajo/' || j.id);
  end if;
end $$;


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
        || case when plazo_de(j.urgency) is not null then '. Si no fue en el horario acordado, indícalo.' else '.' end,
      '#/trabajo/' || j.id);
  end loop;
end $$;
revoke execute on function public.check_plazos() from public, anon, authenticated;
