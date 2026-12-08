-- BLOQUE 1: Habilita RLS y crea políticas multi-tenant correctas.
-- Idempotente: usa DROP POLICY IF EXISTS antes de crear.
-- Ejecutar DESPUÉS de 01_ensure_columns.sql.

-- =====================================================
-- Habilitar RLS en todas las tablas
-- =====================================================
ALTER TABLE historias_clinicas ENABLE ROW LEVEL SECURITY;
ALTER TABLE cuentas_pagar ENABLE ROW LEVEL SECURITY;
ALTER TABLE caja ENABLE ROW LEVEL SECURITY;
ALTER TABLE cuotas_pago ENABLE ROW LEVEL SECURITY;
ALTER TABLE ventas_especializadas ENABLE ROW LEVEL SECURITY;
ALTER TABLE ventas ENABLE ROW LEVEL SECURITY;
ALTER TABLE ventas_detalle ENABLE ROW LEVEL SECURITY;
ALTER TABLE pacientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE citas ENABLE ROW LEVEL SECURITY;
ALTER TABLE envios ENABLE ROW LEVEL SECURITY;
ALTER TABLE contabilidad_ventas ENABLE ROW LEVEL SECURITY;
ALTER TABLE contabilidad_compras ENABLE ROW LEVEL SECURITY;
ALTER TABLE productos ENABLE ROW LEVEL SECURITY;

-- =====================================================
-- historias_clinicas
-- =====================================================
DROP POLICY IF EXISTS "tenant_access" ON historias_clinicas;
CREATE POLICY "tenant_access" ON historias_clinicas
  FOR ALL
  USING (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ))
  WITH CHECK (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ));

-- =====================================================
-- cuentas_pagar
-- =====================================================
DROP POLICY IF EXISTS "tenant_access" ON cuentas_pagar;
CREATE POLICY "tenant_access" ON cuentas_pagar
  FOR ALL
  USING (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ))
  WITH CHECK (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ));

-- =====================================================
-- caja (por empresa_id, que ahora tiene el campo)
-- =====================================================
DROP POLICY IF EXISTS "sede_access" ON caja;
DROP POLICY IF EXISTS "tenant_access" ON caja;
CREATE POLICY "tenant_access" ON caja
  FOR ALL
  USING (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ))
  WITH CHECK (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ));

-- =====================================================
-- cuotas_pago
-- =====================================================
DROP POLICY IF EXISTS "tenant_access" ON cuotas_pago;
CREATE POLICY "tenant_access" ON cuotas_pago
  FOR ALL
  USING (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ))
  WITH CHECK (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ));

-- =====================================================
-- ventas_especializadas
-- =====================================================
DROP POLICY IF EXISTS "tenant_access" ON ventas_especializadas;
CREATE POLICY "tenant_access" ON ventas_especializadas
  FOR ALL
  USING (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ))
  WITH CHECK (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ));

-- =====================================================
-- ventas (tabla de ventas diarias)
-- =====================================================
DROP POLICY IF EXISTS "tenant_access" ON ventas;
CREATE POLICY "tenant_access" ON ventas
  FOR ALL
  USING (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ))
  WITH CHECK (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ));

-- =====================================================
-- ventas_detalle (acceso por empresa a través de ventas)
-- =====================================================
DROP POLICY IF EXISTS "tenant_access" ON ventas_detalle;
CREATE POLICY "tenant_access" ON ventas_detalle
  FOR ALL
  USING (venta_id IN (
    SELECT id FROM ventas WHERE empresa_id IN (
      SELECT empresa_id FROM usuarios_empresas
      WHERE user_id = auth.uid() AND activo = true
    )
  ));

-- =====================================================
-- pacientes
-- =====================================================
DROP POLICY IF EXISTS "tenant_access" ON pacientes;
CREATE POLICY "tenant_access" ON pacientes
  FOR ALL
  USING (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ))
  WITH CHECK (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ));

-- =====================================================
-- citas
-- =====================================================
DROP POLICY IF EXISTS "tenant_access" ON citas;
CREATE POLICY "tenant_access" ON citas
  FOR ALL
  USING (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ))
  WITH CHECK (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ));

-- =====================================================
-- envios
-- =====================================================
DROP POLICY IF EXISTS "tenant_access" ON envios;
CREATE POLICY "tenant_access" ON envios
  FOR ALL
  USING (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ))
  WITH CHECK (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ));

-- =====================================================
-- contabilidad_ventas
-- =====================================================
DROP POLICY IF EXISTS "tenant_access" ON contabilidad_ventas;
CREATE POLICY "tenant_access" ON contabilidad_ventas
  FOR ALL
  USING (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ))
  WITH CHECK (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ));

-- =====================================================
-- contabilidad_compras
-- =====================================================
DROP POLICY IF EXISTS "tenant_access" ON contabilidad_compras;
CREATE POLICY "tenant_access" ON contabilidad_compras
  FOR ALL
  USING (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ))
  WITH CHECK (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ));

-- =====================================================
-- productos
-- =====================================================
DROP POLICY IF EXISTS "tenant_access" ON productos;
CREATE POLICY "tenant_access" ON productos
  FOR ALL
  USING (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ))
  WITH CHECK (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ));

-- Verificación final: lista todas las políticas creadas
SELECT tablename, policyname, cmd FROM pg_policies
WHERE tablename IN (
  'historias_clinicas','cuentas_pagar','caja','cuotas_pago',
  'ventas_especializadas','ventas','ventas_detalle','pacientes',
  'citas','envios','contabilidad_ventas','contabilidad_compras','productos'
)
ORDER BY tablename;
