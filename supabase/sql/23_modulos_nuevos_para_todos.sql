-- 23: Cobranzas, Control de gastos y Asistente virtual habilitados para TODOS los roles
-- (doctor, vendedor, recepción) en todas las empresas. El dueño de cada empresa puede
-- quitarlos después en Configuración → Permisos. Idempotente. Ejecutar después del 22.

-- 1) Permisos por defecto (deben coincidir con PERMISOS_DEFAULT de lib/supabase.js y AuthGuard)
CREATE OR REPLACE FUNCTION permisos_default(p_rol TEXT) RETURNS JSONB
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_rol
    WHEN 'doctor'    THEN '["dashboard","pacientes","agenda","cobranzas","control_gastos","asistente"]'::jsonb
    WHEN 'recepcion' THEN '["dashboard","pacientes","agenda","cobranzas","control_gastos","asistente"]'::jsonb
    WHEN 'vendedor'  THEN '["dashboard","pacientes","ventas","venta_especializada","control_ventas","inventario","cobranzas","control_gastos","asistente"]'::jsonb
    ELSE '[]'::jsonb
  END;
$$;

-- 2) Empresas que ya personalizaron permisos: se agregan los 3 módulos nuevos a cada rol
UPDATE empresas e
SET permisos = (
  SELECT jsonb_object_agg(
    rol,
    CASE WHEN jsonb_typeof(mods) = 'array'
         THEN (SELECT jsonb_agg(DISTINCT x) FROM jsonb_array_elements_text(mods || '["cobranzas","control_gastos","asistente"]'::jsonb) x)
         ELSE mods END
  )
  FROM jsonb_each(e.permisos) AS t(rol, mods)
)
WHERE e.permisos IS NOT NULL
  AND jsonb_typeof(e.permisos) = 'object'
  AND e.permisos <> '{}'::jsonb
  AND EXISTS (
    SELECT 1 FROM jsonb_each(e.permisos) AS y(rol, mods)
    WHERE jsonb_typeof(mods) = 'array'
      AND NOT (mods ? 'cobranzas' AND mods ? 'control_gastos' AND mods ? 'asistente')
  );

-- Verificación: cuántas empresas tienen ya los módulos nuevos en todos sus roles personalizados
SELECT count(*) FILTER (WHERE permisos IS NULL OR permisos = '{}'::jsonb) AS empresas_con_permisos_por_defecto,
       count(*) FILTER (WHERE permisos IS NOT NULL AND permisos <> '{}'::jsonb) AS empresas_personalizadas
FROM empresas;
