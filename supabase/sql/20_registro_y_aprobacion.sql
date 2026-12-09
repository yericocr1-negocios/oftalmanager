-- 20: Registro de nuevas empresas con aprobación del dueño de la plataforma.
-- - Quien se registra desde /registro queda con la empresa y su usuario INACTIVOS
--   (estado_aprobacion = 'pendiente') hasta que el dueño lo apruebe en el Panel Admin.
-- - La creación de cuentas la hace la Edge Function "plataforma" (clave de servicio).
-- Idempotente.

ALTER TABLE empresas ADD COLUMN IF NOT EXISTS estado_aprobacion TEXT DEFAULT 'aprobada';
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS solicitado_at     TIMESTAMPTZ;
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS aprobado_at       TIMESTAMPTZ;
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS contacto_nombre   TEXT;
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS contacto_telefono TEXT;
UPDATE empresas SET estado_aprobacion = 'aprobada' WHERE estado_aprobacion IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'empresas_estado_aprobacion_chk') THEN
    ALTER TABLE empresas ADD CONSTRAINT empresas_estado_aprobacion_chk
      CHECK (estado_aprobacion IN ('pendiente', 'aprobada', 'rechazada'));
  END IF;
END $$;

-- Estado de la cuenta del usuario que inicia sesión (para mostrar "pendiente de aprobación").
-- Funciona aunque su membresía esté inactiva (las políticas normales no se lo mostrarían).
CREATE OR REPLACE FUNCTION mi_estado_cuenta() RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT jsonb_build_object(
      'estado', CASE
        WHEN COALESCE(e.estado_aprobacion, 'aprobada') = 'pendiente' THEN 'pendiente'
        WHEN COALESCE(e.estado_aprobacion, 'aprobada') = 'rechazada' THEN 'rechazada'
        WHEN NOT COALESCE(e.activo, true) THEN 'empresa_inactiva'
        WHEN NOT ue.activo THEN 'usuario_inactivo'
        ELSE 'activo' END,
      'empresa', e.nombre)
    FROM usuarios_empresas ue JOIN empresas e ON e.id = ue.empresa_id
    WHERE ue.user_id = auth.uid()
    ORDER BY ue.activo DESC
    LIMIT 1
  ), jsonb_build_object('estado', 'sin_empresa'));
$$;
REVOKE ALL ON FUNCTION mi_estado_cuenta() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mi_estado_cuenta() TO authenticated;
