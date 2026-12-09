-- 18: Permisos por rol reforzados en la base de datos.
-- Antes: cualquier miembro activo de la empresa podía leer/escribir TODAS sus tablas
-- (el bloqueo por rol era solo en pantalla) y podía modificar la empresa (incluidos los permisos).
-- Ahora: cada tabla sensible exige que el rol del usuario tenga alguno de los módulos que la usan.
-- El admin de la empresa siempre puede todo. Los permisos salen de empresas.permisos
-- (pestaña Configuración → Permisos) o, si la empresa no los personalizó, de los valores por defecto.
-- Idempotente.

-- =====================================================
-- 1. Normalizar empresas.permisos (versiones antiguas guardaban nombres: "Clientes", "Control ventas"...)
-- =====================================================
CREATE OR REPLACE FUNCTION modulo_normalizado(p TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE lower(trim(p))
    WHEN 'clientes' THEN 'pacientes'
    WHEN 'ventas diarias' THEN 'ventas'
    WHEN 'venta especializada' THEN 'venta_especializada'
    WHEN 'control ventas' THEN 'control_ventas'
    WHEN 'envíos' THEN 'envios'
    WHEN 'config' THEN 'configuracion'
    WHEN 'configuración' THEN 'configuracion'
    ELSE lower(trim(p))
  END;
$$;

UPDATE empresas e
SET permisos = n.nuevo
FROM (
  SELECT emp.id,
         jsonb_object_agg(r.key, (
           SELECT COALESCE(jsonb_agg(DISTINCT modulo_normalizado(x)), '[]'::jsonb)
           FROM jsonb_array_elements_text(r.value) x
         )) AS nuevo
  FROM empresas emp, jsonb_each(emp.permisos) r
  WHERE jsonb_typeof(emp.permisos) = 'object' AND jsonb_typeof(r.value) = 'array'
  GROUP BY emp.id
) n
WHERE e.id = n.id AND e.permisos IS DISTINCT FROM n.nuevo;

-- =====================================================
-- 2. Funciones de permiso
-- =====================================================
-- Debe coincidir con PERMISOS_DEFAULT de components/AuthGuard.tsx y app/configuracion/page.tsx
CREATE OR REPLACE FUNCTION permisos_default(p_rol TEXT) RETURNS JSONB
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_rol
    WHEN 'doctor'    THEN '["dashboard","pacientes","agenda"]'::jsonb
    WHEN 'recepcion' THEN '["dashboard","pacientes","agenda"]'::jsonb
    WHEN 'vendedor'  THEN '["dashboard","pacientes","ventas","venta_especializada","control_ventas","inventario"]'::jsonb
    ELSE '[]'::jsonb
  END;
$$;

-- ¿El usuario actual tiene en esta empresa alguno de estos módulos? (admin: siempre sí)
CREATE OR REPLACE FUNCTION puede(p_empresa UUID, p_modulos TEXT[]) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM usuarios_empresas ue
    JOIN empresas e ON e.id = ue.empresa_id
    WHERE ue.user_id = auth.uid()
      AND ue.empresa_id = p_empresa
      AND ue.activo = true
      AND (ue.rol = 'admin'
           OR COALESCE(e.permisos -> ue.rol, permisos_default(ue.rol)) ?| p_modulos)
  );
$$;
REVOKE ALL ON FUNCTION puede(UUID, TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION puede(UUID, TEXT[]) TO authenticated, anon;

-- =====================================================
-- 3. Tablas con acceso solo por módulo (lectura y escritura)
-- =====================================================
DO $$
DECLARE
  t RECORD;
BEGIN
  FOR t IN SELECT * FROM (VALUES
    ('caja',                          ARRAY['ventas','venta_especializada','control_ventas','finanzas','reportes','contabilidad']),
    ('ventas',                        ARRAY['ventas','control_ventas','finanzas','reportes','contabilidad']),
    ('ventas_especializadas',         ARRAY['venta_especializada','control_ventas','finanzas','reportes','contabilidad']),
    ('ventas_especializadas_detalle', ARRAY['venta_especializada','control_ventas','finanzas','reportes','contabilidad']),
    ('cuotas_pago',                   ARRAY['ventas','venta_especializada','control_ventas','finanzas']),
    ('contabilidad_ventas',           ARRAY['ventas','finanzas','contabilidad','tributario']),
    ('contabilidad_compras',          ARRAY['finanzas','contabilidad','tributario']),
    ('cuentas_pagar',                 ARRAY['finanzas','contabilidad','tributario']),
    ('envios',                        ARRAY['envios']),
    ('comprobantes_electronicos',     ARRAY['ventas','venta_especializada','contabilidad','configuracion']),
    ('recordatorios',                 ARRAY['configuracion'])
  ) AS v(tabla, modulos)
  LOOP
    IF to_regclass('public.' || t.tabla) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tabla);
    EXECUTE format('DROP POLICY IF EXISTS "tenant_access" ON %I', t.tabla);
    EXECUTE format('DROP POLICY IF EXISTS "rol_access" ON %I', t.tabla);
    EXECUTE format(
      'CREATE POLICY "rol_access" ON %I FOR ALL TO authenticated USING (puede(empresa_id, %L)) WITH CHECK (puede(empresa_id, %L))',
      t.tabla, t.modulos, t.modulos);
  END LOOP;
END $$;

-- ventas_detalle no tiene empresa_id: hereda el permiso de su venta
-- (la subconsulta a "ventas" ya pasa por la política rol_access de ventas)
DROP POLICY IF EXISTS "tenant_access" ON ventas_detalle;
DROP POLICY IF EXISTS "rol_access" ON ventas_detalle;
CREATE POLICY "rol_access" ON ventas_detalle FOR ALL TO authenticated
  USING (venta_id IN (SELECT id FROM ventas))
  WITH CHECK (venta_id IN (SELECT id FROM ventas));

-- =====================================================
-- 4. Tablas que todo el equipo puede LEER, pero solo ciertos módulos pueden MODIFICAR
--    (productos: el vendedor descuenta stock al vender; doctores/sedes: se eligen en agenda y ventas)
-- =====================================================
DO $$
DECLARE
  t RECORD;
BEGIN
  FOR t IN SELECT * FROM (VALUES
    ('productos',            ARRAY['inventario','ventas','venta_especializada']),
    ('stock',                ARRAY['inventario','ventas','venta_especializada']),
    ('categorias_productos', ARRAY['inventario']),
    ('doctores',             ARRAY['configuracion']),
    ('sedes',                ARRAY['configuracion'])
  ) AS v(tabla, modulos)
  LOOP
    IF to_regclass('public.' || t.tabla) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tabla);
    EXECUTE format('DROP POLICY IF EXISTS "tenant_access" ON %I', t.tabla);
    EXECUTE format('DROP POLICY IF EXISTS "tenant_read" ON %I', t.tabla);
    EXECUTE format('DROP POLICY IF EXISTS "rol_write" ON %I', t.tabla);
    EXECUTE format(
      'CREATE POLICY "tenant_read" ON %I FOR SELECT TO authenticated USING (empresa_id IN (SELECT mis_empresas()))',
      t.tabla);
    EXECUTE format(
      'CREATE POLICY "rol_write" ON %I FOR ALL TO authenticated USING (puede(empresa_id, %L)) WITH CHECK (puede(empresa_id, %L))',
      t.tabla, t.modulos, t.modulos);
  END LOOP;
END $$;

-- =====================================================
-- 5. Empresa: todos la leen; SOLO el admin la modifica (antes cualquier miembro podía cambiar los permisos)
-- =====================================================
DROP POLICY IF EXISTS "tenant_access" ON empresas;
DROP POLICY IF EXISTS "tenant_read" ON empresas;
DROP POLICY IF EXISTS "admin_update" ON empresas;
CREATE POLICY "tenant_read" ON empresas FOR SELECT TO authenticated
  USING (id IN (SELECT mis_empresas()));
CREATE POLICY "admin_update" ON empresas FOR UPDATE TO authenticated
  USING (es_miembro_empresa(id, true)) WITH CHECK (es_miembro_empresa(id, true));

-- Sin cambios (todo el equipo de la empresa): pacientes, citas, historias_clinicas, paciente_tokens, usuarios.
-- usuarios_empresas ya era: cada uno se ve a sí mismo y a su equipo; solo el admin escribe.
