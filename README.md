# Socorrón (antes Manitas)

Web app móvil (PWA) para reparaciones y reformas pequeñas en Madrid y alrededores.
Clientes piden trabajos (solicitud exclusiva a un profesional o URGENCIA a los cercanos disponibles),
los profesionales aceptan o rechazan, chatean y se valoran mutuamente.

**App:** https://vlotca.github.io/socorron/ (en el móvil: menú del navegador › "Añadir a pantalla de inicio")

## Modos
- **Demo** (sin claves): datos guardados en el propio navegador, con profesionales de ejemplo.
- **Real** (Supabase): cuentas, base de datos y fotos compartidas. Claves públicas en `.env.production`

## Puesta en marcha de Supabase
1. Crear proyecto en https://supabase.com (región EU).
2. SQL Editor › pegar `supabase/schema.sql` › Run.
3. Authentication › URL Configuration › Site URL = `https://vlotca.github.io/socorron/`.
4. Poner Project URL y clave publishable en `.env.production`.

## Ajustes de negocio
Todo en `src/config.js`: nombre, categorías, zonas, precios de salida de urgencias y modelo de cobro
(`gratis`, `por_trabajo` 5 €, `cuota` 15 €/mes).

## Desarrollo
```
npm install
npm run dev
```
