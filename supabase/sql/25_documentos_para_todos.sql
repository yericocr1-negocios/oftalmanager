-- 25: Documentos habilitado por defecto para TODOS los roles (doctor, vendedor, recepción).
-- El dueño de cada empresa puede quitarlo después en Configuración → Permisos. Idempotente.

-- 1) Permisos por defecto (deben coincidir con PERMISOS_DEFAULT de lib/supabase.js, AuthGuard y Configuración)
CREATE OR REPLACE FUNCTION permisos_default(p_rol TEXT) RETURNS JSONB
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_rol
    WHEN 'doctor'    THEN '["dashboard","pacientes","agenda","cobranzas","control_gastos","documentos","asistente"]'::jsonb
    WHEN 'recepcion' THEN '["dashboard","pacientes","agenda","cobranzas","control_gastos","documentos","asistente"]'::jsonb
    WHEN 'vendedor'  THEN '["dashboard","pacientes","ventas","venta_especializada","control_ventas","inventario","cobranzas","control_gastos","documentos","asistente"]'::jsonb
    ELSE '[]'::jsonb
  END;
$$;

-- 2) Empresas que ya personalizaron permisos: se agrega "documentos" a cada rol
UPDATE empresas e
SET permisos = (
  SELECT jsonb_object_agg(
    rol,
    CASE WHEN jsonb_typeof(mods) = 'array'
         THEN (SELECT jsonb_agg(DISTINCT x) FROM jsonb_array_elements_text(mods || '["documentos"]'::jsonb) x)
         ELSE mods END
  )
  FROM jsonb_each(e.permisos) AS t(rol, mods)
)
WHERE e.permisos IS NOT NULL
  AND jsonb_typeof(e.permisos) = 'object'
  AND e.permisos <> '{}'::jsonb
  AND EXISTS (
    SELECT 1 FROM jsonb_each(e.permisos) AS y(rol, mods)
    WHERE jsonb_typeof(mods) = 'array' AND NOT (mods ? 'documentos')
  );

-- Verificación
SELECT permisos_default('doctor') ? 'documentos' AS doctor_ok,
       permisos_default('vendedor') ? 'documentos' AS vendedor_ok,
       permisos_default('recepcion') ? 'documentos' AS recepcion_ok,
       (SELECT count(*) FROM empresas e, jsonb_each(e.permisos) y(rol, mods)
         WHERE jsonb_typeof(e.permisos) = 'object' AND jsonb_typeof(mods) = 'array' AND NOT (mods ? 'documentos')) AS roles_sin_documentos;
