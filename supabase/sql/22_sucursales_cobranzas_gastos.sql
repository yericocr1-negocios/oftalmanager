-- 22: Sucursal en todos los módulos, Cobranzas enlazadas a cada venta y Control de gastos.
-- Idempotente. Ejecutar en Supabase > SQL Editor después de 01..21.
--
-- Qué hace:
--  1) "Sucursal" (sede_id) en ventas especializadas, envíos, cuotas por cobrar y caja.
--  2) Cada cuota por cobrar queda ligada a su venta (venta_especializada_id), con total de cuotas,
--     N° de guía/factura y comentario. Si se elimina la venta, se eliminan sus cuotas.
--  3) Cuentas por pagar (Finanzas) = Control de gastos: misma tabla con categoría, detalle por tipo
--     (luz, banco, alquiler...) y los datos del pago (quién pagó, cómo y cuándo).
--  4) Permisos: nuevos módulos cobranzas, control_gastos y asistente.

-- =====================================================
-- 1. Sucursal (sede) en todas las tablas que la necesitan
-- =====================================================
ALTER TABLE ventas_especializadas ADD COLUMN IF NOT EXISTS sede_id UUID;
ALTER TABLE envios                ADD COLUMN IF NOT EXISTS sede_id UUID;
ALTER TABLE cuotas_pago           ADD COLUMN IF NOT EXISTS sede_id UUID;
ALTER TABLE caja                  ADD COLUMN IF NOT EXISTS sede_id UUID;
ALTER TABLE cuentas_pagar         ADD COLUMN IF NOT EXISTS sede_id UUID;

CREATE INDEX IF NOT EXISTS idx_vesp_sede    ON ventas_especializadas(sede_id);
CREATE INDEX IF NOT EXISTS idx_envios_sede  ON envios(sede_id);
CREATE INDEX IF NOT EXISTS idx_cuotas_sede  ON cuotas_pago(sede_id);

-- Empresas con UNA sola sede: los registros antiguos sin sede quedan en esa sede
WITH unica AS (
  SELECT empresa_id, (array_agg(id))[1] AS sede_id
  FROM sedes GROUP BY empresa_id HAVING count(*) = 1
)
UPDATE ventas_especializadas t SET sede_id = u.sede_id FROM unica u
WHERE t.empresa_id = u.empresa_id AND t.sede_id IS NULL;

WITH unica AS (
  SELECT empresa_id, (array_agg(id))[1] AS sede_id
  FROM sedes GROUP BY empresa_id HAVING count(*) = 1
)
UPDATE envios t SET sede_id = u.sede_id FROM unica u
WHERE t.empresa_id = u.empresa_id AND t.sede_id IS NULL;

WITH unica AS (
  SELECT empresa_id, (array_agg(id))[1] AS sede_id
  FROM sedes GROUP BY empresa_id HAVING count(*) = 1
)
UPDATE cuotas_pago t SET sede_id = u.sede_id FROM unica u
WHERE t.empresa_id = u.empresa_id AND t.sede_id IS NULL;

-- =====================================================
-- 2. Cuotas por cobrar enlazadas a la venta (Cobranzas)
-- =====================================================
ALTER TABLE cuotas_pago ADD COLUMN IF NOT EXISTS cliente_nombre     TEXT;
ALTER TABLE cuotas_pago ADD COLUMN IF NOT EXISTS ciudad             TEXT;
ALTER TABLE cuotas_pago ADD COLUMN IF NOT EXISTS numero_cuota       INT DEFAULT 1;
ALTER TABLE cuotas_pago ADD COLUMN IF NOT EXISTS monto              NUMERIC DEFAULT 0;
ALTER TABLE cuotas_pago ADD COLUMN IF NOT EXISTS color_estado       TEXT DEFAULT 'naranja';
ALTER TABLE cuotas_pago ADD COLUMN IF NOT EXISTS monto_pagado       NUMERIC DEFAULT 0;
ALTER TABLE cuotas_pago ADD COLUMN IF NOT EXISTS fecha_pagado       DATE;
ALTER TABLE cuotas_pago ADD COLUMN IF NOT EXISTS sucursal           TEXT;
ALTER TABLE cuotas_pago ADD COLUMN IF NOT EXISTS fecha_vencimiento  DATE;
ALTER TABLE cuotas_pago ADD COLUMN IF NOT EXISTS estado             TEXT DEFAULT 'pendiente';
ALTER TABLE cuotas_pago ADD COLUMN IF NOT EXISTS total_cuotas       INT;
ALTER TABLE cuotas_pago ADD COLUMN IF NOT EXISTS guia_factura       TEXT;
ALTER TABLE cuotas_pago ADD COLUMN IF NOT EXISTS comentario         TEXT;
ALTER TABLE cuotas_pago ADD COLUMN IF NOT EXISTS metodo_pago        TEXT;
ALTER TABLE cuotas_pago ADD COLUMN IF NOT EXISTS created_at         TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE cuotas_pago ADD COLUMN IF NOT EXISTS venta_especializada_id UUID
  REFERENCES ventas_especializadas(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_cuotas_venta_esp ON cuotas_pago(venta_especializada_id);
CREATE INDEX IF NOT EXISTS idx_cuotas_vencimiento ON cuotas_pago(empresa_id, fecha_vencimiento);

-- Total de cuotas para las cuotas antiguas: el mayor número de cuota del mismo cliente
UPDATE cuotas_pago c SET total_cuotas = x.total
FROM (
  SELECT empresa_id, COALESCE(paciente_id::TEXT, lower(cliente_nombre)) AS k, max(numero_cuota) AS total
  FROM cuotas_pago GROUP BY 1, 2
) x
WHERE c.total_cuotas IS NULL
  AND c.empresa_id = x.empresa_id
  AND COALESCE(c.paciente_id::TEXT, lower(c.cliente_nombre)) = x.k;

-- Movimientos de caja ligados a la cuota cobrada o al gasto pagado
ALTER TABLE caja ADD COLUMN IF NOT EXISTS cuota_id UUID;
ALTER TABLE caja ADD COLUMN IF NOT EXISTS gasto_id UUID;

-- =====================================================
-- 3. Control de gastos (misma tabla que Finanzas > Cuentas por pagar)
-- =====================================================
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS categoria        TEXT;            -- luz, agua, banco, alquiler...
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS detalle          JSONB DEFAULT '{}'::jsonb; -- campos según la categoría
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS periodo          TEXT;            -- ej. "2026-12"
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS responsable      TEXT;            -- encargado de pagarlo
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS comentario       TEXT;
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS grupo_id         UUID;            -- cuotas de un mismo préstamo / gasto repetido
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS numero_cuota     INT;
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS total_cuotas     INT;
-- Segunda capa: datos del pago (se llenan cuando ya se pagó)
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS fecha_pago       DATE;
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS metodo_pago      TEXT;
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS pagado_por       TEXT;
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS numero_operacion TEXT;
CREATE INDEX IF NOT EXISTS idx_cpagar_vencimiento ON cuentas_pagar(empresa_id, fecha_vencimiento);
CREATE INDEX IF NOT EXISTS idx_cpagar_grupo ON cuentas_pagar(grupo_id);

-- =====================================================
-- 4. Permisos: los nuevos módulos pueden leer/escribir las tablas que usan
--    (mismo esquema que el SQL 18; el admin siempre puede todo)
-- =====================================================
DO $$
DECLARE
  t RECORD;
BEGIN
  FOR t IN SELECT * FROM (VALUES
    ('caja',                          ARRAY['ventas','venta_especializada','control_ventas','finanzas','reportes','contabilidad','cobranzas','control_gastos']),
    ('ventas_especializadas',         ARRAY['venta_especializada','control_ventas','finanzas','reportes','contabilidad','cobranzas']),
    ('ventas_especializadas_detalle', ARRAY['venta_especializada','control_ventas','finanzas','reportes','contabilidad']),
    ('cuotas_pago',                   ARRAY['ventas','venta_especializada','control_ventas','finanzas','cobranzas']),
    ('cuentas_pagar',                 ARRAY['finanzas','contabilidad','tributario','control_gastos'])
  ) AS v(tabla, modulos)
  LOOP
    IF to_regclass('public.' || t.tabla) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tabla);
    EXECUTE format('DROP POLICY IF EXISTS "rol_access" ON %I', t.tabla);
    EXECUTE format(
      'CREATE POLICY "rol_access" ON %I FOR ALL TO authenticated USING (puede(empresa_id, %L)) WITH CHECK (puede(empresa_id, %L))',
      t.tabla, t.modulos, t.modulos);
  END LOOP;
END $$;

-- Verificación
SELECT 'cuotas_pago.venta_especializada_id' AS chequeo,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'cuotas_pago' AND column_name = 'venta_especializada_id')::TEXT AS ok
UNION ALL
SELECT 'cuentas_pagar.categoria',
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'cuentas_pagar' AND column_name = 'categoria')::TEXT
UNION ALL
SELECT 'envios.sede_id',
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'envios' AND column_name = 'sede_id')::TEXT;
