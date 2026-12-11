-- 009: la función de avisos (rapid-handler) entra con service_role y necesita leer/borrar push_subscriptions.
-- Este proyecto de Supabase no da permisos por defecto, así que se conceden aquí.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
