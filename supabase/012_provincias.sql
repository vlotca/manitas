-- 012: las zonas pasan a ser capitales de provincia. Todo lo que había (zonas de Madrid) pasa a "Madrid".
update public.profiles
   set zones = array(select distinct case when z in ('Madrid capital','Zona Norte','Zona Este','Zona Sur','Zona Sureste','Zona Oeste','Sierra') then 'Madrid' else z end
                     from unnest(zones) z),
       zone = case when zone in ('Madrid capital','Zona Norte','Zona Este','Zona Sur','Zona Sureste','Zona Oeste','Sierra') then 'Madrid' else zone end,
       town = case when role = 'pro' then '' else town end;
update public.jobs
   set zone = 'Madrid'
 where zone in ('Madrid capital','Zona Norte','Zona Este','Zona Sur','Zona Sureste','Zona Oeste','Sierra');
