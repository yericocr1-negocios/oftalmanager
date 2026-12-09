-- 21: Eliminar por completo una empresa (cliente de la plataforma) y TODA su información.
-- Solo la usa la Edge Function "plataforma" (acción "eliminar", exclusiva del dueño),
-- con la clave de servicio: nadie más puede ejecutarla.
-- Todo ocurre en una sola transacción: si algo falla, no se borra nada.
-- Borra también las cuentas de acceso cuyos usuarios solo pertenecían a esta empresa
-- (nunca las de un administrador de plataforma).
-- Idempotente.

CREATE OR REPLACE FUNCTION eliminar_empresa_completa(p_empresa UUID)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_nombre   TEXT;
  v_usuarios UUID[];
  v_resumen  JSONB := '{}'::jsonb;
  v_n        INT;
  v_pend     TEXT[];
  v_sig      TEXT[];
  t          TEXT;
  v_pasada   INT := 0;
BEGIN
  SELECT nombre INTO v_nombre FROM empresas WHERE id = p_empresa;
  IF v_nombre IS NULL THEN RAISE EXCEPTION 'Empresa no encontrada'; END IF;

  -- Cuentas que se borran: solo pertenecen a esta empresa y no son dueños de la plataforma
  SELECT COALESCE(array_agg(ue.user_id), '{}') INTO v_usuarios
  FROM usuarios_empresas ue
  WHERE ue.empresa_id = p_empresa
    AND NOT EXISTS (SELECT 1 FROM usuarios_empresas o WHERE o.user_id = ue.user_id AND o.empresa_id <> p_empresa)
    AND NOT EXISTS (SELECT 1 FROM platform_admins pa WHERE pa.user_id = ue.user_id);

  -- Tablas hijas sin empresa_id
  DELETE FROM adjuntos WHERE historia_id IN (SELECT id FROM historias_clinicas WHERE empresa_id = p_empresa);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_resumen := v_resumen || jsonb_build_object('adjuntos', v_n);
  DELETE FROM auditoria WHERE usuario_id IN (SELECT id FROM usuarios WHERE empresa_id = p_empresa);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_resumen := v_resumen || jsonb_build_object('auditoria', v_n);
  DELETE FROM ventas_detalle WHERE venta_id IN (SELECT id FROM ventas WHERE empresa_id = p_empresa);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_resumen := v_resumen || jsonb_build_object('ventas_detalle', v_n);

  -- Todas las tablas con empresa_id. Se repite por pasadas hasta respetar el orden
  -- de las llaves foráneas (primero las hijas, luego las madres).
  SELECT array_agg(c.table_name::text) INTO v_pend
  FROM information_schema.columns c
  JOIN pg_tables pt ON pt.schemaname = 'public' AND pt.tablename = c.table_name
  WHERE c.table_schema = 'public' AND c.column_name = 'empresa_id';

  WHILE cardinality(v_pend) > 0 AND v_pasada < 15 LOOP
    v_pasada := v_pasada + 1;
    v_sig := '{}';
    FOREACH t IN ARRAY v_pend LOOP
      BEGIN
        EXECUTE format('DELETE FROM %I WHERE empresa_id = $1', t) USING p_empresa;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        v_resumen := v_resumen || jsonb_build_object(t, COALESCE((v_resumen ->> t)::int, 0) + v_n);
      EXCEPTION WHEN foreign_key_violation THEN
        v_sig := v_sig || t; -- todavía tiene hijas: se reintenta en la siguiente pasada
      END;
    END LOOP;
    v_pend := v_sig;
  END LOOP;
  IF cardinality(v_pend) > 0 THEN
    RAISE EXCEPTION 'No se pudo borrar todo (tablas bloqueadas: %). No se borró nada.', array_to_string(v_pend, ', ');
  END IF;

  DELETE FROM empresas WHERE id = p_empresa;
  DELETE FROM auth.users WHERE id = ANY (v_usuarios);

  RETURN jsonb_build_object('empresa', v_nombre, 'cuentas_borradas', cardinality(v_usuarios), 'filas', v_resumen);
END $$;

REVOKE ALL ON FUNCTION eliminar_empresa_completa(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION eliminar_empresa_completa(UUID) TO service_role;
