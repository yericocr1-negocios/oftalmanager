-- BLOQUE 6: Portal del paciente, recordatorios (WhatsApp/email, listo para OptiChatBot),
-- datos técnicos de lentes y preparación de facturación electrónica (Nubefact).
-- Idempotente. Ejecutar en Supabase > SQL Editor después de 01..06.

-- =====================================================
-- Helper: ¿el usuario actual pertenece a la empresa? (y ¿es admin?)
-- =====================================================
CREATE OR REPLACE FUNCTION es_miembro_empresa(p_empresa UUID, p_solo_admin BOOLEAN DEFAULT false)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM usuarios_empresas
    WHERE user_id = auth.uid() AND empresa_id = p_empresa AND activo = true
      AND (NOT p_solo_admin OR rol = 'admin')
  );
$$;
REVOKE ALL ON FUNCTION es_miembro_empresa(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION es_miembro_empresa(UUID, BOOLEAN) TO authenticated;

-- =====================================================
-- 1. PORTAL DEL PACIENTE
-- =====================================================
CREATE TABLE IF NOT EXISTS paciente_tokens (
  id            UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  empresa_id    UUID NOT NULL,
  paciente_id   UUID NOT NULL REFERENCES pacientes(id) ON DELETE CASCADE,
  -- 64 caracteres hex aleatorios (2 UUID v4): imposible de adivinar
  token         TEXT NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  activo        BOOLEAN NOT NULL DEFAULT true,
  expires_at    TIMESTAMPTZ,
  ultimo_acceso TIMESTAMPTZ,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_paciente_tokens_paciente ON paciente_tokens(paciente_id, activo);

ALTER TABLE paciente_tokens ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tenant_access" ON paciente_tokens;
CREATE POLICY "tenant_access" ON paciente_tokens
  FOR ALL
  USING (empresa_id IN (SELECT empresa_id FROM usuarios_empresas WHERE user_id = auth.uid() AND activo = true))
  WITH CHECK (
    empresa_id IN (SELECT empresa_id FROM usuarios_empresas WHERE user_id = auth.uid() AND activo = true)
    AND paciente_id IN (SELECT id FROM pacientes WHERE pacientes.empresa_id = paciente_tokens.empresa_id)
  );
-- Nota: el público (anon) NO tiene acceso a esta tabla. Solo entra por las funciones de abajo.

-- Resuelve un token válido -> (empresa_id, paciente_id). Uso interno.
CREATE OR REPLACE FUNCTION portal_resolver_token(p_token TEXT)
RETURNS TABLE(empresa_id UUID, paciente_id UUID)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.empresa_id, t.paciente_id
  FROM paciente_tokens t
  JOIN pacientes p ON p.id = t.paciente_id AND p.empresa_id = t.empresa_id
  WHERE t.token = p_token AND length(p_token) >= 32
    AND t.activo = true AND (t.expires_at IS NULL OR t.expires_at > NOW())
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION portal_resolver_token(TEXT) FROM PUBLIC, anon, authenticated;

-- Devuelve SOLO los datos de ese paciente (columnas elegidas una por una)
CREATE OR REPLACE FUNCTION portal_datos(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_emp UUID; v_pac UUID; r JSONB;
BEGIN
  SELECT empresa_id, paciente_id INTO v_emp, v_pac FROM portal_resolver_token(p_token);
  IF v_pac IS NULL THEN RETURN NULL; END IF;

  UPDATE paciente_tokens SET ultimo_acceso = NOW() WHERE token = p_token;

  SELECT jsonb_build_object(
    'empresa', (SELECT jsonb_build_object('nombre', e.nombre, 'telefono', e.telefono, 'direccion', e.direccion, 'email', e.email)
                FROM empresas e WHERE e.id = v_emp),
    'paciente', (SELECT jsonb_build_object('nombres', p.nombres, 'apellidos', p.apellidos)
                 FROM pacientes p WHERE p.id = v_pac),
    'citas', COALESCE((SELECT jsonb_agg(jsonb_build_object('fecha', c.fecha, 'hora', c.hora, 'doctor', c.doctor,
                         'especialidad', c.especialidad, 'estado', c.estado) ORDER BY c.fecha DESC, c.hora DESC)
                       FROM citas c WHERE c.paciente_id = v_pac AND c.empresa_id = v_emp), '[]'::jsonb),
    'compras', COALESCE((
        SELECT jsonb_agg(x ORDER BY x->>'fecha' DESC) FROM (
          SELECT jsonb_build_object('fecha', v.created_at::date, 'tipo', 'Venta', 'total', v.total,
                   'detalle', (SELECT string_agg(d.nombre_producto || ' x' || d.cantidad, ', ') FROM ventas_detalle d WHERE d.venta_id = v.id)) AS x
          FROM ventas v WHERE v.paciente_id = v_pac AND v.empresa_id = v_emp
          UNION ALL
          SELECT jsonb_build_object('fecha', ve.fecha_venta, 'tipo', 'Venta especializada', 'total', ve.monto,
                   'detalle', COALESCE(ve.guia_factura, ''))
          FROM ventas_especializadas ve WHERE ve.paciente_id = v_pac AND ve.empresa_id = v_emp
        ) s), '[]'::jsonb),
    'receta', (SELECT jsonb_build_object('fecha', COALESCE(h.fecha, h.created_at::date), 'doctor', h.doctor,
                 'tipo_prescripcion', h.tipo_prescripcion, 'adicion', h.adicion_media,
                 'lejos_od', h.lejos_od, 'lejos_oi', h.lejos_oi, 'cerca_od', h.cerca_od, 'cerca_oi', h.cerca_oi,
                 'inter_od', h.inter_od, 'inter_oi', h.inter_oi, 'tratamiento', h.tratamiento)
               FROM historias_clinicas h WHERE h.paciente_id = v_pac AND h.empresa_id = v_emp
               ORDER BY COALESCE(h.fecha, h.created_at::date) DESC, h.created_at DESC LIMIT 1),
    'envios', COALESCE((SELECT jsonb_agg(jsonb_build_object('fecha', en.fecha, 'empresa_envio', en.empresa_envio,
                          'numero_envio', en.numero_envio, 'codigo_envio', en.codigo_envio, 'tema', en.tema) ORDER BY en.fecha DESC)
                        FROM envios en WHERE en.paciente_id = v_pac AND en.empresa_id = v_emp), '[]'::jsonb),
    'cuotas', COALESCE((SELECT jsonb_agg(jsonb_build_object('numero', cp.numero_cuota, 'monto', cp.monto,
                          'vence', cp.fecha_vencimiento, 'estado', cp.estado) ORDER BY cp.fecha_vencimiento)
                        FROM cuotas_pago cp WHERE cp.paciente_id = v_pac AND cp.empresa_id = v_emp), '[]'::jsonb)
  ) INTO r;
  RETURN r;
END $$;
REVOKE ALL ON FUNCTION portal_datos(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION portal_datos(TEXT) TO anon, authenticated;

-- El paciente pide una cita (queda como 'solicitada' en la Agenda para que la clínica confirme)
CREATE OR REPLACE FUNCTION portal_pedir_cita(p_token TEXT, p_fecha DATE, p_hora TEXT, p_motivo TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_emp UUID; v_pac UUID; v_pend INT;
BEGIN
  SELECT empresa_id, paciente_id INTO v_emp, v_pac FROM portal_resolver_token(p_token);
  IF v_pac IS NULL THEN RAISE EXCEPTION 'Enlace no válido o vencido'; END IF;
  IF p_fecha IS NULL OR p_fecha < CURRENT_DATE OR p_fecha > CURRENT_DATE + 180 THEN
    RAISE EXCEPTION 'Elige una fecha entre hoy y los próximos 6 meses';
  END IF;
  IF p_hora IS NULL OR p_hora !~ '^\d{2}:\d{2}' THEN RAISE EXCEPTION 'Hora no válida'; END IF;

  SELECT COUNT(*) INTO v_pend FROM citas
  WHERE paciente_id = v_pac AND empresa_id = v_emp AND estado = 'solicitada' AND fecha >= CURRENT_DATE;
  IF v_pend >= 3 THEN RAISE EXCEPTION 'Ya tienes 3 solicitudes pendientes. La clínica te contactará.'; END IF;

  INSERT INTO citas (empresa_id, paciente_id, doctor, fecha, hora, estado, notas)
  VALUES (v_emp, v_pac, 'Sin asignar', p_fecha, substring(p_hora from 1 for 5), 'solicitada',
          'Solicitada desde el portal del paciente: ' || left(COALESCE(p_motivo, ''), 500));
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION portal_pedir_cita(TEXT, DATE, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION portal_pedir_cita(TEXT, DATE, TEXT, TEXT) TO anon, authenticated;

-- Obtiene (o crea) el token activo de un paciente. Uso interno (recordatorios).
CREATE OR REPLACE FUNCTION token_portal_paciente(p_empresa UUID, p_paciente UUID)
RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v TEXT;
BEGIN
  SELECT token INTO v FROM paciente_tokens
  WHERE empresa_id = p_empresa AND paciente_id = p_paciente AND activo = true
    AND (expires_at IS NULL OR expires_at > NOW())
  ORDER BY created_at DESC LIMIT 1;
  IF v IS NULL THEN
    INSERT INTO paciente_tokens (empresa_id, paciente_id) VALUES (p_empresa, p_paciente) RETURNING token INTO v;
  END IF;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION token_portal_paciente(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- =====================================================
-- 2. RECORDATORIOS (cola de mensajes, lista para OptiChatBot)
-- =====================================================
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS recordatorios_activos  BOOLEAN DEFAULT false;
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS recordatorio_dias_cita INT DEFAULT 1;
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS meses_graduacion       INT DEFAULT 12;
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS plantilla_cita TEXT DEFAULT
  'Hola {nombre}, te recordamos tu cita en {empresa} el {fecha} a las {hora} con {doctor}. Ver detalles: {portal}';
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS plantilla_graduacion TEXT DEFAULT
  'Hola {nombre}, ya pasó más de un año desde tu última medida de vista en {empresa} ({ultima}). Te recomendamos un nuevo control. Agenda aquí: {portal}';

CREATE TABLE IF NOT EXISTS recordatorios (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  empresa_id      UUID NOT NULL,
  paciente_id     UUID REFERENCES pacientes(id) ON DELETE CASCADE,
  tipo            TEXT NOT NULL CHECK (tipo IN ('cita_proxima','graduacion_vencida')),
  canal           TEXT NOT NULL DEFAULT 'whatsapp' CHECK (canal IN ('whatsapp','email')),
  destino         TEXT NOT NULL,           -- teléfono o email
  mensaje         TEXT NOT NULL,           -- {portal} se reemplaza al enviar por el link del portal
  portal_token    TEXT,
  clave           TEXT NOT NULL,           -- evita duplicados (ej. cita:<id>)
  programado_para TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  estado          TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','enviado','error','cancelado')),
  intentos        INT NOT NULL DEFAULT 0,
  error           TEXT,
  enviado_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (empresa_id, clave)
);
CREATE INDEX IF NOT EXISTS idx_recordatorios_cola ON recordatorios(empresa_id, estado, programado_para);

ALTER TABLE recordatorios ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tenant_access" ON recordatorios;
CREATE POLICY "tenant_access" ON recordatorios
  FOR ALL
  USING (empresa_id IN (SELECT empresa_id FROM usuarios_empresas WHERE user_id = auth.uid() AND activo = true))
  WITH CHECK (empresa_id IN (SELECT empresa_id FROM usuarios_empresas WHERE user_id = auth.uid() AND activo = true));

-- Genera recordatorios de UNA empresa. Uso interno.
CREATE OR REPLACE FUNCTION generar_recordatorios_empresa(p_empresa UUID)
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  emp RECORD; r RECORD; v_token TEXT; v_msg TEXT; v_dest TEXT; v_canal TEXT; v_n INT := 0; v_rows INT;
BEGIN
  SELECT * INTO emp FROM empresas WHERE id = p_empresa;
  IF emp IS NULL THEN RETURN 0; END IF;

  -- a) Citas próximas (programadas/confirmadas en los próximos N días)
  FOR r IN
    SELECT c.id, c.fecha, c.hora, c.doctor, p.id AS pid, p.nombres, p.telefono, p.email
    FROM citas c JOIN pacientes p ON p.id = c.paciente_id AND p.empresa_id = c.empresa_id
    WHERE c.empresa_id = p_empresa
      AND c.estado IN ('programada','confirmada')
      AND c.fecha BETWEEN CURRENT_DATE AND CURRENT_DATE + COALESCE(emp.recordatorio_dias_cita, 1)
      AND (COALESCE(p.telefono,'') <> '' OR COALESCE(p.email,'') <> '')
  LOOP
    v_canal := CASE WHEN COALESCE(r.telefono,'') <> '' THEN 'whatsapp' ELSE 'email' END;
    v_dest  := CASE WHEN v_canal = 'whatsapp' THEN r.telefono ELSE r.email END;
    v_token := token_portal_paciente(p_empresa, r.pid);
    v_msg := replace(replace(replace(replace(replace(COALESCE(emp.plantilla_cita, ''),
               '{nombre}', COALESCE(r.nombres,'')), '{empresa}', COALESCE(emp.nombre,'')),
               '{fecha}', to_char(r.fecha, 'DD/MM/YYYY')), '{hora}', left(COALESCE(r.hora::text,''), 5)),
               '{doctor}', COALESCE(r.doctor,''));
    INSERT INTO recordatorios (empresa_id, paciente_id, tipo, canal, destino, mensaje, portal_token, clave)
    VALUES (p_empresa, r.pid, 'cita_proxima', v_canal, v_dest, v_msg, v_token, 'cita:' || r.id)
    ON CONFLICT (empresa_id, clave) DO NOTHING;
    GET DIAGNOSTICS v_rows = ROW_COUNT; v_n := v_n + v_rows;
  END LOOP;

  -- b) Graduación vencida (última historia clínica hace más de N meses)
  FOR r IN
    SELECT p.id AS pid, p.nombres, p.telefono, p.email, u.ultima
    FROM pacientes p
    JOIN LATERAL (
      SELECT MAX(COALESCE(h.fecha, h.created_at::date)) AS ultima
      FROM historias_clinicas h WHERE h.paciente_id = p.id AND h.empresa_id = p_empresa
    ) u ON u.ultima IS NOT NULL
    WHERE p.empresa_id = p_empresa
      AND u.ultima < CURRENT_DATE - make_interval(months => COALESCE(emp.meses_graduacion, 12))
      AND (COALESCE(p.telefono,'') <> '' OR COALESCE(p.email,'') <> '')
  LOOP
    v_canal := CASE WHEN COALESCE(r.telefono,'') <> '' THEN 'whatsapp' ELSE 'email' END;
    v_dest  := CASE WHEN v_canal = 'whatsapp' THEN r.telefono ELSE r.email END;
    v_token := token_portal_paciente(p_empresa, r.pid);
    v_msg := replace(replace(replace(COALESCE(emp.plantilla_graduacion, ''),
               '{nombre}', COALESCE(r.nombres,'')), '{empresa}', COALESCE(emp.nombre,'')),
               '{ultima}', to_char(r.ultima, 'DD/MM/YYYY'));
    INSERT INTO recordatorios (empresa_id, paciente_id, tipo, canal, destino, mensaje, portal_token, clave)
    VALUES (p_empresa, r.pid, 'graduacion_vencida', v_canal, v_dest, v_msg, v_token,
            'graduacion:' || r.pid || ':' || r.ultima)
    ON CONFLICT (empresa_id, clave) DO NOTHING;
    GET DIAGNOSTICS v_rows = ROW_COUNT; v_n := v_n + v_rows;
  END LOOP;

  RETURN v_n;
END $$;
REVOKE ALL ON FUNCTION generar_recordatorios_empresa(UUID) FROM PUBLIC, anon, authenticated;

-- Botón "Generar ahora" desde la app (solo la empresa del usuario)
CREATE OR REPLACE FUNCTION generar_mis_recordatorios()
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_emp UUID;
BEGIN
  SELECT empresa_id INTO v_emp FROM usuarios_empresas WHERE user_id = auth.uid() AND activo = true LIMIT 1;
  IF v_emp IS NULL THEN RAISE EXCEPTION 'Sin empresa'; END IF;
  RETURN generar_recordatorios_empresa(v_emp);
END $$;
REVOKE ALL ON FUNCTION generar_mis_recordatorios() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION generar_mis_recordatorios() TO authenticated;

-- Para el programador automático (pg_cron): todas las empresas con recordatorios activos
CREATE OR REPLACE FUNCTION generar_recordatorios_todas()
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e RECORD; n INT := 0;
BEGIN
  FOR e IN SELECT id FROM empresas WHERE recordatorios_activos = true AND COALESCE(activo, true) = true LOOP
    n := n + generar_recordatorios_empresa(e.id);
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION generar_recordatorios_todas() FROM PUBLIC, anon, authenticated;

-- ---------- Integración con OptiChatBot (API key por empresa) ----------
CREATE TABLE IF NOT EXISTS integraciones_bot (
  empresa_id    UUID PRIMARY KEY,
  api_key_hash  TEXT NOT NULL,      -- solo se guarda el hash SHA-256, nunca la clave
  api_key_hint  TEXT,               -- últimos 4 caracteres para reconocerla
  activo        BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE integraciones_bot ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admin_read" ON integraciones_bot;
CREATE POLICY "admin_read" ON integraciones_bot FOR SELECT USING (es_miembro_empresa(empresa_id, true));

-- Crea/rota la API key. Devuelve la clave UNA sola vez.
CREATE OR REPLACE FUNCTION generar_api_key_bot()
RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_emp UUID; v_key TEXT;
BEGIN
  SELECT empresa_id INTO v_emp FROM usuarios_empresas
  WHERE user_id = auth.uid() AND activo = true AND rol = 'admin' LIMIT 1;
  IF v_emp IS NULL THEN RAISE EXCEPTION 'Solo el administrador puede generar la clave'; END IF;
  v_key := 'omk_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  INSERT INTO integraciones_bot (empresa_id, api_key_hash, api_key_hint, activo)
  VALUES (v_emp, encode(sha256(convert_to(v_key, 'UTF8')), 'hex'), right(v_key, 4), true)
  ON CONFLICT (empresa_id) DO UPDATE
    SET api_key_hash = EXCLUDED.api_key_hash, api_key_hint = EXCLUDED.api_key_hint, activo = true, created_at = NOW();
  RETURN v_key;
END $$;
REVOKE ALL ON FUNCTION generar_api_key_bot() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION generar_api_key_bot() TO authenticated;

CREATE OR REPLACE FUNCTION bot_empresa(p_api_key TEXT)
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT empresa_id FROM integraciones_bot
  WHERE activo = true AND p_api_key IS NOT NULL AND length(p_api_key) > 20
    AND api_key_hash = encode(sha256(convert_to(p_api_key, 'UTF8')), 'hex');
$$;
REVOKE ALL ON FUNCTION bot_empresa(TEXT) FROM PUBLIC, anon, authenticated;

-- El bot pide los recordatorios pendientes de SU empresa
CREATE OR REPLACE FUNCTION bot_recordatorios_pendientes(p_api_key TEXT, p_limite INT DEFAULT 50)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_emp UUID := bot_empresa(p_api_key);
BEGIN
  IF v_emp IS NULL THEN RAISE EXCEPTION 'API key no válida'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', r.id, 'tipo', r.tipo, 'canal', r.canal, 'destino', r.destino,
             'mensaje', r.mensaje, 'portal_token', r.portal_token, 'programado_para', r.programado_para))
    FROM (SELECT * FROM recordatorios
          WHERE empresa_id = v_emp AND estado = 'pendiente' AND programado_para <= NOW()
          ORDER BY programado_para LIMIT LEAST(GREATEST(p_limite, 1), 200)) r
  ), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION bot_recordatorios_pendientes(TEXT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bot_recordatorios_pendientes(TEXT, INT) TO anon, authenticated;

-- El bot informa el resultado del envío
CREATE OR REPLACE FUNCTION bot_marcar_recordatorio(p_api_key TEXT, p_id UUID, p_estado TEXT, p_error TEXT DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_emp UUID := bot_empresa(p_api_key);
BEGIN
  IF v_emp IS NULL THEN RAISE EXCEPTION 'API key no válida'; END IF;
  IF p_estado NOT IN ('enviado','error') THEN RAISE EXCEPTION 'Estado debe ser enviado o error'; END IF;
  UPDATE recordatorios
  SET estado = p_estado, intentos = intentos + 1, error = left(p_error, 500),
      enviado_at = CASE WHEN p_estado = 'enviado' THEN NOW() ELSE enviado_at END
  WHERE id = p_id AND empresa_id = v_emp;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION bot_marcar_recordatorio(TEXT, UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bot_marcar_recordatorio(TEXT, UUID, TEXT, TEXT) TO anon, authenticated;

-- ---------- Programación automática diaria (OPCIONAL) ----------
-- 1) En Supabase: Database > Extensions > activa "pg_cron".
-- 2) Luego ejecuta (8:00 a.m. Perú = 13:00 UTC):
-- SELECT cron.schedule('recordatorios-diarios', '0 13 * * *', $$SELECT generar_recordatorios_todas()$$);

-- =====================================================
-- 3. CATÁLOGO: datos técnicos de lentes
-- =====================================================
ALTER TABLE productos ADD COLUMN IF NOT EXISTS es_lente          BOOLEAN DEFAULT false;
ALTER TABLE productos ADD COLUMN IF NOT EXISTS tipo_lente        TEXT;     -- monofocal, bifocal, progresivo, ocupacional
ALTER TABLE productos ADD COLUMN IF NOT EXISTS indice_refraccion NUMERIC;  -- 1.50, 1.56, 1.59, 1.61, 1.67, 1.74
ALTER TABLE productos ADD COLUMN IF NOT EXISTS grosor            TEXT;     -- estándar, delgado, extra delgado...
ALTER TABLE productos ADD COLUMN IF NOT EXISTS tratamiento       TEXT;     -- antirreflejo, blue cut, fotocromático...
ALTER TABLE productos ADD COLUMN IF NOT EXISTS linea_marca       TEXT;
ALTER TABLE productos ADD COLUMN IF NOT EXISTS material          TEXT;
CREATE INDEX IF NOT EXISTS idx_productos_lentes ON productos(empresa_id, es_lente);

-- =====================================================
-- 4. FACTURACIÓN ELECTRÓNICA (Nubefact) — solo preparación
-- =====================================================
CREATE TABLE IF NOT EXISTS facturacion_config (
  empresa_id        UUID PRIMARY KEY,
  proveedor         TEXT NOT NULL DEFAULT 'nubefact',
  ruta              TEXT,              -- URL de la API que entrega Nubefact a cada empresa
  token             TEXT,              -- secreto: NO se puede leer desde la app (ver GRANTs abajo)
  token_configurado BOOLEAN GENERATED ALWAYS AS (token IS NOT NULL AND token <> '') STORED,
  serie_factura     TEXT DEFAULT 'F001',
  serie_boleta      TEXT DEFAULT 'B001',
  modo              TEXT NOT NULL DEFAULT 'pruebas' CHECK (modo IN ('pruebas','produccion')),
  activo            BOOLEAN NOT NULL DEFAULT false,
  updated_at        TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE facturacion_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admin_read" ON facturacion_config;
CREATE POLICY "admin_read" ON facturacion_config FOR SELECT USING (es_miembro_empresa(empresa_id, true));
-- La app solo puede LEER columnas no secretas; escribir solo por la función de abajo.
REVOKE ALL ON facturacion_config FROM anon, authenticated;
GRANT SELECT (empresa_id, proveedor, ruta, token_configurado, serie_factura, serie_boleta, modo, activo, updated_at)
  ON facturacion_config TO authenticated;

CREATE OR REPLACE FUNCTION guardar_facturacion_config(
  p_ruta TEXT, p_token TEXT, p_serie_factura TEXT, p_serie_boleta TEXT, p_modo TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_emp UUID;
BEGIN
  SELECT empresa_id INTO v_emp FROM usuarios_empresas
  WHERE user_id = auth.uid() AND activo = true AND rol = 'admin' LIMIT 1;
  IF v_emp IS NULL THEN RAISE EXCEPTION 'Solo el administrador puede configurar la facturación'; END IF;
  IF p_modo NOT IN ('pruebas','produccion') THEN RAISE EXCEPTION 'Modo no válido'; END IF;
  INSERT INTO facturacion_config (empresa_id, ruta, token, serie_factura, serie_boleta, modo, updated_at)
  VALUES (v_emp, p_ruta, NULLIF(p_token, ''), upper(p_serie_factura), upper(p_serie_boleta), p_modo, NOW())
  ON CONFLICT (empresa_id) DO UPDATE SET
    ruta = EXCLUDED.ruta,
    token = COALESCE(NULLIF(p_token, ''), facturacion_config.token),  -- vacío = conservar el token actual
    serie_factura = EXCLUDED.serie_factura, serie_boleta = EXCLUDED.serie_boleta,
    modo = EXCLUDED.modo, updated_at = NOW();
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION guardar_facturacion_config(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION guardar_facturacion_config(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

CREATE TABLE IF NOT EXISTS comprobantes_electronicos (
  id                     UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  empresa_id             UUID NOT NULL,
  tipo                   TEXT NOT NULL CHECK (tipo IN ('factura','boleta','nota_credito','nota_debito')),
  serie                  TEXT NOT NULL,
  numero                 INT NOT NULL,
  fecha_emision          DATE NOT NULL DEFAULT CURRENT_DATE,
  cliente_tipo_doc       TEXT,   -- 6 = RUC, 1 = DNI, - = sin documento
  cliente_num_doc        TEXT,
  cliente_denominacion   TEXT,
  cliente_direccion      TEXT,
  cliente_email          TEXT,
  moneda                 TEXT NOT NULL DEFAULT 'PEN',
  total_gravada          NUMERIC NOT NULL DEFAULT 0,
  total_igv              NUMERIC NOT NULL DEFAULT 0,
  total                  NUMERIC NOT NULL DEFAULT 0,
  venta_id               UUID,
  venta_especializada_id UUID,
  estado                 TEXT NOT NULL DEFAULT 'borrador'
                           CHECK (estado IN ('borrador','enviado','aceptado','rechazado','anulado')),
  sunat_descripcion      TEXT,
  enlace_pdf             TEXT,
  enlace_xml             TEXT,
  enlace_cdr             TEXT,
  payload                JSONB,
  respuesta              JSONB,
  created_at             TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (empresa_id, serie, numero)
);
CREATE INDEX IF NOT EXISTS idx_comprobantes_empresa ON comprobantes_electronicos(empresa_id, fecha_emision DESC);
ALTER TABLE comprobantes_electronicos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tenant_access" ON comprobantes_electronicos;
CREATE POLICY "tenant_access" ON comprobantes_electronicos
  FOR ALL
  USING (empresa_id IN (SELECT empresa_id FROM usuarios_empresas WHERE user_id = auth.uid() AND activo = true))
  WITH CHECK (empresa_id IN (SELECT empresa_id FROM usuarios_empresas WHERE user_id = auth.uid() AND activo = true));

-- Verificación
SELECT tablename, policyname, cmd FROM pg_policies
WHERE tablename IN ('paciente_tokens','recordatorios','integraciones_bot','facturacion_config','comprobantes_electronicos')
ORDER BY tablename;
