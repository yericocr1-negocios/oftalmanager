-- 13: Recordatorios automáticos diarios con pg_cron.
-- Todos los días a las 7:00 a.m. hora de Perú (12:00 UTC) se ejecuta
-- generar_recordatorios_todas(), que crea los recordatorios de las empresas
-- con "recordatorios_activos" = true. No duplica: cada recordatorio tiene una
-- clave única (empresa_id, clave), así que correrlo varias veces es seguro.
-- Idempotente: se puede ejecutar varias veces.

CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Quita la tarea si ya existía (para poder cambiar la hora re-ejecutando este archivo)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'generar-recordatorios-diario') THEN
    PERFORM cron.unschedule('generar-recordatorios-diario');
  END IF;
END $$;

SELECT cron.schedule(
  'generar-recordatorios-diario',
  '0 12 * * *',                         -- 12:00 UTC = 07:00 hora de Perú
  $$SELECT public.generar_recordatorios_todas()$$
);
