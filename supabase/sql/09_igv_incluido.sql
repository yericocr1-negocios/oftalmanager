-- IGV INCLUIDO: los montos registrados ya incluyen el 18% de IGV.
--   IGV = monto - monto / 1.18   (antes se guardaba monto * 0.18, como si fuera encima)
-- Recalcula el campo "impuesto" guardado en registros anteriores.
-- Idempotente: se puede ejecutar varias veces y da el mismo resultado.

ALTER TABLE contabilidad_compras ADD COLUMN IF NOT EXISTS impuesto NUMERIC DEFAULT 0;
ALTER TABLE contabilidad_ventas  ADD COLUMN IF NOT EXISTS impuesto NUMERIC DEFAULT 0;

UPDATE contabilidad_compras
SET impuesto = ROUND((COALESCE(monto, 0) - COALESCE(monto, 0) / 1.18)::NUMERIC, 2)
WHERE impuesto IS DISTINCT FROM ROUND((COALESCE(monto, 0) - COALESCE(monto, 0) / 1.18)::NUMERIC, 2);

UPDATE contabilidad_ventas
SET impuesto = ROUND((COALESCE(monto_venta, 0) - COALESCE(monto_venta, 0) / 1.18)::NUMERIC, 2)
WHERE impuesto IS DISTINCT FROM ROUND((COALESCE(monto_venta, 0) - COALESCE(monto_venta, 0) / 1.18)::NUMERIC, 2);

-- Verificación (ejemplo: un monto de 118.00 debe tener impuesto 18.00)
SELECT 'compras' AS tabla, monto, impuesto FROM contabilidad_compras LIMIT 5;
