-- Página pública de citas por empresa: /citas/<codigo_citas>
-- Antes /citas guardaba citas SIN empresa_id (fallaba con RLS y podía mezclar negocios).
-- Ahora cada empresa tiene su propio enlace y el público solo entra por 2 funciones.
-- Idempotente. Ejecutar en Supabase > SQL Editor después de 01..07.

-- 1. Código público de citas por empresa (12 caracteres al azar, distinto para cada una)
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS codigo_citas TEXT
  DEFAULT substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
UPDATE empresas SET codigo_citas = substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)
WHERE codigo_citas IS NULL OR codigo_citas = '';
CREATE UNIQUE INDEX IF NOT EXISTS ux_empresas_codigo_citas ON empresas(codigo_citas);

-- 2. Datos públicos para el formulario: nombre de la empresa y sus doctores activos
CREATE OR REPLACE FUNCTION citas_publicas_info(p_codigo TEXT)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_emp RECORD;
BEGIN
  SELECT id, nombre, telefono, direccion INTO v_emp FROM empresas
  WHERE codigo_citas = p_codigo AND length(p_codigo) >= 8 AND COALESCE(activo, true) = true;
  IF v_emp.id IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'empresa', jsonb_build_object('nombre', v_emp.nombre, 'telefono', v_emp.telefono, 'direccion', v_emp.direccion),
    'doctores', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('nombre', trim(COALESCE(d.nombres,'') || ' ' || COALESCE(d.apellidos,'')),
                                          'especialidad', d.especialidad) ORDER BY d.nombres)
      FROM doctores d WHERE d.empresa_id = v_emp.id AND d.activo = true
    ), '[]'::jsonb)
  );
END $$;
REVOKE ALL ON FUNCTION citas_publicas_info(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION citas_publicas_info(TEXT) TO anon, authenticated;

-- 3. Crear la solicitud de cita en la empresa correcta (queda 'solicitada' en la Agenda)
CREATE OR REPLACE FUNCTION citas_publicas_crear(
  p_codigo TEXT, p_nombre TEXT, p_telefono TEXT, p_email TEXT,
  p_doctor TEXT, p_fecha DATE, p_hora TEXT, p_comentarios TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_emp UUID; v_doctor TEXT; v_recientes INT;
BEGIN
  SELECT id INTO v_emp FROM empresas
  WHERE codigo_citas = p_codigo AND length(p_codigo) >= 8 AND COALESCE(activo, true) = true;
  IF v_emp IS NULL THEN RAISE EXCEPTION 'Enlace de citas no válido'; END IF;

  IF COALESCE(trim(p_nombre), '') = '' THEN RAISE EXCEPTION 'Ingresa tu nombre'; END IF;
  IF COALESCE(trim(p_telefono), '') = '' AND COALESCE(trim(p_email), '') = '' THEN
    RAISE EXCEPTION 'Ingresa un teléfono o email para poder confirmarte';
  END IF;
  IF p_fecha IS NULL OR p_fecha < CURRENT_DATE OR p_fecha > CURRENT_DATE + 180 THEN
    RAISE EXCEPTION 'Elige una fecha entre hoy y los próximos 6 meses';
  END IF;
  IF p_hora IS NULL OR p_hora !~ '^\d{2}:\d{2}' THEN RAISE EXCEPTION 'Hora no válida'; END IF;

  -- Freno anti-spam: máximo 20 solicitudes públicas por empresa por hora
  SELECT COUNT(*) INTO v_recientes FROM citas
  WHERE empresa_id = v_emp AND estado = 'solicitada' AND paciente_id IS NULL
    AND created_at > NOW() - INTERVAL '1 hour';
  IF v_recientes >= 20 THEN RAISE EXCEPTION 'Hay muchas solicitudes en este momento. Intenta en unos minutos o llámanos.'; END IF;

  -- El doctor solo se acepta si existe en esa empresa
  SELECT trim(COALESCE(d.nombres,'') || ' ' || COALESCE(d.apellidos,'')) INTO v_doctor
  FROM doctores d
  WHERE d.empresa_id = v_emp AND d.activo = true
    AND trim(COALESCE(d.nombres,'') || ' ' || COALESCE(d.apellidos,'')) = trim(COALESCE(p_doctor, ''))
  LIMIT 1;

  INSERT INTO citas (empresa_id, doctor, fecha, hora, estado, notas)
  VALUES (v_emp, COALESCE(v_doctor, 'Sin asignar'), p_fecha, substring(p_hora from 1 for 5), 'solicitada',
    left('Solicitud web | Cliente: ' || trim(p_nombre) ||
         ' | Tel: ' || COALESCE(NULLIF(trim(p_telefono), ''), '-') ||
         ' | Email: ' || COALESCE(NULLIF(trim(p_email), ''), '-') ||
         ' | Comentarios: ' || COALESCE(NULLIF(trim(p_comentarios), ''), '-'), 1000));
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION citas_publicas_crear(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION citas_publicas_crear(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, TEXT, TEXT) TO anon, authenticated;

-- 4. Asegurar columnas usadas
ALTER TABLE citas ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

-- 5. Citas antiguas creadas desde /citas sin empresa: quedan huérfanas (nadie las ve por RLS).
--    Revísalas con esta consulta y, si quieres, asígnalas a mano a su empresa:
-- SELECT id, fecha, hora, doctor, notas FROM citas WHERE empresa_id IS NULL ORDER BY fecha DESC;
-- UPDATE citas SET empresa_id = '<id-de-la-empresa>' WHERE id IN ('...');

-- Verificación
SELECT id, nombre, codigo_citas FROM empresas ORDER BY nombre;
