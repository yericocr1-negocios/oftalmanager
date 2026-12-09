-- BLOQUE 5: Inventario (códigos únicos, stock) y Venta especializada (guía con productos).
-- Idempotente. Ejecutar en Supabase > SQL Editor después de 01..05.

-- =====================================================
-- 1. productos: columnas necesarias
-- =====================================================
ALTER TABLE productos ADD COLUMN IF NOT EXISTS codigo        TEXT;
ALTER TABLE productos ADD COLUMN IF NOT EXISTS codigo_barras TEXT;
ALTER TABLE productos ADD COLUMN IF NOT EXISTS costo         NUMERIC DEFAULT 0;
ALTER TABLE productos ADD COLUMN IF NOT EXISTS precio        NUMERIC DEFAULT 0;
ALTER TABLE productos ADD COLUMN IF NOT EXISTS stock         NUMERIC DEFAULT 0;
ALTER TABLE productos ADD COLUMN IF NOT EXISTS margen        NUMERIC DEFAULT 0;

-- =====================================================
-- 2. Código corto único por producto (P00001, P00002...) por empresa
-- =====================================================
-- 2a. Si hay códigos repetidos dentro de una misma empresa, se conserva el
--     primero y a los demás se les asigna un código nuevo (paso 2b).
WITH dup AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY empresa_id, LOWER(BTRIM(codigo)) ORDER BY id) AS rn
  FROM productos
  WHERE codigo IS NOT NULL AND BTRIM(codigo) <> ''
)
UPDATE productos p SET codigo = NULL FROM dup WHERE p.id = dup.id AND dup.rn > 1;

-- 2b. Asignar código a productos que no tienen
DO $$
DECLARE r RECORD; n INT;
BEGIN
  FOR r IN SELECT id, empresa_id FROM productos WHERE codigo IS NULL OR BTRIM(codigo) = '' ORDER BY empresa_id, id LOOP
    SELECT COALESCE(MAX(SUBSTRING(codigo FROM '^P(\d+)$')::INT), 0) + 1 INTO n
    FROM productos WHERE empresa_id IS NOT DISTINCT FROM r.empresa_id AND codigo ~ '^P\d+$';
    UPDATE productos SET codigo = 'P' || LPAD(n::TEXT, 5, '0') WHERE id = r.id;
  END LOOP;
END $$;

-- 2c. Trigger: al crear (o dejar vacío) un producto se le asigna el siguiente código
CREATE OR REPLACE FUNCTION asignar_codigo_producto() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE n INT;
BEGIN
  IF NEW.codigo IS NULL OR BTRIM(NEW.codigo) = '' THEN
    SELECT COALESCE(MAX(SUBSTRING(codigo FROM '^P(\d+)$')::INT), 0) + 1 INTO n
    FROM productos WHERE empresa_id IS NOT DISTINCT FROM NEW.empresa_id AND codigo ~ '^P\d+$';
    NEW.codigo := 'P' || LPAD(n::TEXT, 5, '0');
  ELSE
    NEW.codigo := BTRIM(NEW.codigo);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_asignar_codigo_producto ON productos;
CREATE TRIGGER trg_asignar_codigo_producto
  BEFORE INSERT OR UPDATE OF codigo ON productos
  FOR EACH ROW EXECUTE FUNCTION asignar_codigo_producto();

-- 2d. Unicidad (sin distinguir mayúsculas) dentro de cada empresa
CREATE UNIQUE INDEX IF NOT EXISTS ux_productos_empresa_codigo
  ON productos(empresa_id, LOWER(codigo))
  WHERE codigo IS NOT NULL AND codigo <> '';
CREATE INDEX IF NOT EXISTS idx_productos_empresa_barras ON productos(empresa_id, codigo_barras);

-- =====================================================
-- 3. Ajustar stock de forma atómica (respeta RLS: solo productos de tu empresa)
--    p_delta negativo = descontar, positivo = devolver/reponer
-- =====================================================
CREATE OR REPLACE FUNCTION ajustar_stock(p_producto_id UUID, p_delta NUMERIC)
RETURNS NUMERIC
LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE nuevo NUMERIC;
BEGIN
  UPDATE productos SET stock = COALESCE(stock, 0) + p_delta
  WHERE id = p_producto_id
  RETURNING stock INTO nuevo;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto % no encontrado o sin permiso', p_producto_id;
  END IF;
  RETURN nuevo;
END $$;
GRANT EXECUTE ON FUNCTION ajustar_stock(UUID, NUMERIC) TO authenticated;

-- =====================================================
-- 4. ventas_detalle: enlazar al producto vendido
-- =====================================================
ALTER TABLE ventas_detalle ADD COLUMN IF NOT EXISTS producto_id UUID;
CREATE INDEX IF NOT EXISTS idx_ventas_detalle_producto ON ventas_detalle(producto_id);

-- =====================================================
-- 5. pacientes (clientes mayoristas): RUC, nombre de óptica, persona a cargo
-- =====================================================
ALTER TABLE pacientes ADD COLUMN IF NOT EXISTS ruc           TEXT;
ALTER TABLE pacientes ADD COLUMN IF NOT EXISTS nombre_optica TEXT;
ALTER TABLE pacientes ADD COLUMN IF NOT EXISTS encargado     TEXT;
ALTER TABLE pacientes ADD COLUMN IF NOT EXISTS direccion     TEXT;
ALTER TABLE pacientes ADD COLUMN IF NOT EXISTS ciudad        TEXT;

-- =====================================================
-- 6. ventas_especializadas: datos extra de la guía
--    (sigue siendo la única tabla que leen Control de ventas y Contabilidad)
-- =====================================================
ALTER TABLE ventas_especializadas ADD COLUMN IF NOT EXISTS sede_id         UUID;
ALTER TABLE ventas_especializadas ADD COLUMN IF NOT EXISTS paciente_id     UUID;
ALTER TABLE ventas_especializadas ADD COLUMN IF NOT EXISTS direccion       TEXT;
ALTER TABLE ventas_especializadas ADD COLUMN IF NOT EXISTS nombre_optica   TEXT;
ALTER TABLE ventas_especializadas ADD COLUMN IF NOT EXISTS encargado       TEXT;
ALTER TABLE ventas_especializadas ADD COLUMN IF NOT EXISTS subtotal        NUMERIC DEFAULT 0;
ALTER TABLE ventas_especializadas ADD COLUMN IF NOT EXISTS descuento_pct   NUMERIC DEFAULT 0;
ALTER TABLE ventas_especializadas ADD COLUMN IF NOT EXISTS precio_costo    NUMERIC DEFAULT 0;
ALTER TABLE ventas_especializadas ADD COLUMN IF NOT EXISTS precio_unitario NUMERIC DEFAULT 0;
ALTER TABLE ventas_especializadas ADD COLUMN IF NOT EXISTS margen          NUMERIC DEFAULT 0;
ALTER TABLE ventas_especializadas ADD COLUMN IF NOT EXISTS envio           NUMERIC DEFAULT 0;
ALTER TABLE ventas_especializadas ADD COLUMN IF NOT EXISTS origen          TEXT DEFAULT 'manual';
CREATE INDEX IF NOT EXISTS idx_vesp_paciente ON ventas_especializadas(paciente_id);

-- =====================================================
-- 7. Detalle (productos) de cada venta especializada
-- =====================================================
CREATE TABLE IF NOT EXISTS ventas_especializadas_detalle (
  id                       UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  empresa_id               UUID NOT NULL,
  venta_especializada_id   UUID NOT NULL REFERENCES ventas_especializadas(id) ON DELETE CASCADE,
  producto_id              UUID,
  codigo                   TEXT,
  nombre_producto          TEXT NOT NULL,
  cantidad                 NUMERIC NOT NULL DEFAULT 1,
  precio_unitario          NUMERIC NOT NULL DEFAULT 0,
  costo_unitario           NUMERIC NOT NULL DEFAULT 0,
  subtotal                 NUMERIC NOT NULL DEFAULT 0,
  created_at               TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vesp_det_venta    ON ventas_especializadas_detalle(venta_especializada_id);
CREATE INDEX IF NOT EXISTS idx_vesp_det_empresa  ON ventas_especializadas_detalle(empresa_id);
CREATE INDEX IF NOT EXISTS idx_vesp_det_producto ON ventas_especializadas_detalle(producto_id);

ALTER TABLE ventas_especializadas_detalle ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tenant_access" ON ventas_especializadas_detalle;
CREATE POLICY "tenant_access" ON ventas_especializadas_detalle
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
-- 8. Registrar venta especializada en UNA transacción:
--    cabecera + productos + descuento de stock. Si algo falla, no se guarda nada.
--    SECURITY INVOKER: se aplican las políticas RLS del usuario que vende.
-- =====================================================
CREATE OR REPLACE FUNCTION registrar_venta_especializada(p_venta JSONB, p_items JSONB)
RETURNS UUID
LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE
  v_id      UUID;
  v_empresa UUID := (p_venta->>'empresa_id')::UUID;
  v_cols    TEXT;
  it        JSONB;
BEGIN
  IF v_empresa IS NULL THEN RAISE EXCEPTION 'Falta empresa_id'; END IF;
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'La venta no tiene productos'; END IF;

  SELECT string_agg(quote_ident(k), ', ') INTO v_cols FROM jsonb_object_keys(p_venta) AS k;
  EXECUTE format(
    'INSERT INTO ventas_especializadas (%1$s) SELECT %1$s FROM jsonb_populate_record(NULL::ventas_especializadas, $1) RETURNING id',
    v_cols
  ) USING p_venta INTO v_id;

  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    INSERT INTO ventas_especializadas_detalle
      (empresa_id, venta_especializada_id, producto_id, codigo, nombre_producto, cantidad, precio_unitario, costo_unitario, subtotal)
    VALUES (
      v_empresa, v_id,
      NULLIF(it->>'producto_id', '')::UUID,
      it->>'codigo',
      it->>'nombre_producto',
      COALESCE((it->>'cantidad')::NUMERIC, 1),
      COALESCE((it->>'precio_unitario')::NUMERIC, 0),
      COALESCE((it->>'costo_unitario')::NUMERIC, 0),
      COALESCE((it->>'subtotal')::NUMERIC, 0)
    );
    IF NULLIF(it->>'producto_id', '') IS NOT NULL THEN
      PERFORM ajustar_stock((it->>'producto_id')::UUID, -COALESCE((it->>'cantidad')::NUMERIC, 1));
    END IF;
  END LOOP;

  RETURN v_id;
END $$;
GRANT EXECUTE ON FUNCTION registrar_venta_especializada(JSONB, JSONB) TO authenticated;

-- =====================================================
-- 9. Permisos: el nuevo módulo 'venta_especializada' se habilita
--    para los roles que ya tenían 'ventas' (el dueño puede cambiarlo luego)
-- =====================================================
UPDATE empresas e
SET permisos = (
  SELECT jsonb_object_agg(
    rol,
    CASE WHEN mods ? 'ventas' AND NOT mods ? 'venta_especializada'
         THEN mods || '["venta_especializada"]'::jsonb
         ELSE mods END
  )
  FROM jsonb_each(e.permisos) AS x(rol, mods)
)
WHERE e.permisos IS NOT NULL
  AND jsonb_typeof(e.permisos) = 'object'
  AND e.permisos <> '{}'::jsonb
  AND EXISTS (
    SELECT 1 FROM jsonb_each(e.permisos) AS y(rol, mods)
    WHERE jsonb_typeof(mods) = 'array' AND mods ? 'ventas' AND NOT mods ? 'venta_especializada'
  );

-- Verificación
SELECT 'productos_sin_codigo' AS chequeo, COUNT(*)::TEXT AS valor FROM productos WHERE codigo IS NULL OR codigo = ''
UNION ALL
SELECT 'tabla_detalle_existe', (to_regclass('public.ventas_especializadas_detalle') IS NOT NULL)::TEXT
UNION ALL
SELECT 'funciones', string_agg(proname, ', ') FROM pg_proc WHERE proname IN ('ajustar_stock','registrar_venta_especializada','asignar_codigo_producto');
