-- Compras: indicar en cada compra cómo viene el IGV.
--   incluido  = el monto ya incluye IGV (por defecto, como hasta ahora)
--   adicional = el proveedor cotizó sin IGV; se suma 18% encima (el monto guardado es el total con IGV)
--   exonerado = la compra no tiene IGV (no da crédito fiscal)
-- Idempotente. Ejecutar en Supabase > SQL Editor después de 09.

ALTER TABLE contabilidad_compras ADD COLUMN IF NOT EXISTS tipo_igv TEXT NOT NULL DEFAULT 'incluido';
ALTER TABLE cuentas_pagar        ADD COLUMN IF NOT EXISTS tipo_igv TEXT NOT NULL DEFAULT 'incluido';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contabilidad_compras_tipo_igv_chk') THEN
    ALTER TABLE contabilidad_compras ADD CONSTRAINT contabilidad_compras_tipo_igv_chk
      CHECK (tipo_igv IN ('incluido','adicional','exonerado'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cuentas_pagar_tipo_igv_chk') THEN
    ALTER TABLE cuentas_pagar ADD CONSTRAINT cuentas_pagar_tipo_igv_chk
      CHECK (tipo_igv IN ('incluido','adicional','exonerado'));
  END IF;
END $$;

-- Verificación
SELECT table_name, column_name, column_default FROM information_schema.columns
WHERE column_name = 'tipo_igv' AND table_name IN ('contabilidad_compras','cuentas_pagar');
