-- Limpieza de seguridad (RLS).
-- 1) Las políticas antiguas "usuarios ven sus ..." NO revisaban si el trabajador está activo:
--    un trabajador desactivado seguía viendo los datos. Se eliminan y quedan solo las
--    políticas "tenant_access", que exigen usuarios_empresas.activo = true.
-- 2) categorias_productos y doctores solo tenían la política antigua: se les crea tenant_access ANTES.
-- 3) sedes, stock y usuarios tenían RLS DESACTIVADO (cualquiera con la clave pública podía leerlas
--    o modificarlas de todas las empresas). Se activa RLS con política por empresa.
-- Idempotente. Ejecutar en Supabase > SQL Editor después de 01..10.

-- =====================================================
-- 1. tenant_access en tablas que no lo tenían
-- =====================================================
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['categorias_productos','doctores','sedes','stock','usuarios'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "tenant_access" ON %I', t);
    EXECUTE format($p$
      CREATE POLICY "tenant_access" ON %I
        FOR ALL
        USING (empresa_id IN (SELECT empresa_id FROM usuarios_empresas WHERE user_id = auth.uid() AND activo = true))
        WITH CHECK (empresa_id IN (SELECT empresa_id FROM usuarios_empresas WHERE user_id = auth.uid() AND activo = true))
    $p$, t);
  END LOOP;
END $$;

-- El panel /admin (super admin de la plataforma) crea la sede principal de cada empresa nueva
DROP POLICY IF EXISTS "platform_admin_access" ON sedes;
CREATE POLICY "platform_admin_access" ON sedes
  FOR ALL
  USING (EXISTS (SELECT 1 FROM platform_admins WHERE user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM platform_admins WHERE user_id = auth.uid()));

-- =====================================================
-- 2. Eliminar políticas antiguas (sin chequeo de trabajador activo)
-- =====================================================
DROP POLICY IF EXISTS "usuarios ven su caja"                    ON caja;
DROP POLICY IF EXISTS "usuarios ven sus categorias"             ON categorias_productos;
DROP POLICY IF EXISTS "usuarios ven sus citas"                  ON citas;
DROP POLICY IF EXISTS "usuarios ven su contabilidad compras"    ON contabilidad_compras;
DROP POLICY IF EXISTS "usuarios ven su contabilidad ventas"     ON contabilidad_ventas;
DROP POLICY IF EXISTS "usuarios ven sus cuentas pagar"          ON cuentas_pagar;
DROP POLICY IF EXISTS "usuarios ven sus cuotas"                 ON cuotas_pago;
DROP POLICY IF EXISTS "usuarios ven sus doctores"               ON doctores;
DROP POLICY IF EXISTS "usuarios ven sus envios"                 ON envios;
DROP POLICY IF EXISTS "usuarios ven sus historias"              ON historias_clinicas;
DROP POLICY IF EXISTS "usuarios actualizan sus pacientes"       ON pacientes;
DROP POLICY IF EXISTS "usuarios eliminan sus pacientes"         ON pacientes;
DROP POLICY IF EXISTS "usuarios insertan sus pacientes"         ON pacientes;
DROP POLICY IF EXISTS "usuarios ven sus pacientes"              ON pacientes;
DROP POLICY IF EXISTS "usuarios ven sus productos"              ON productos;
DROP POLICY IF EXISTS "usuarios ven sus ventas"                 ON ventas;
DROP POLICY IF EXISTS "usuarios ven sus ventas especializadas"  ON ventas_especializadas;

-- Verificación: tablas públicas sin RLS (debe salir vacío) y políticas antiguas restantes (debe salir vacío)
SELECT 'sin_rls' AS problema, tablename FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity
UNION ALL
SELECT 'politica_antigua', tablename || ': ' || policyname FROM pg_policies WHERE schemaname = 'public' AND policyname LIKE 'usuarios %';
