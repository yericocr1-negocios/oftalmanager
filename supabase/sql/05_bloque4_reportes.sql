-- BLOQUE 4: Índices de performance para Reportes y Dashboard.
-- Idempotente. Ejecutar en Supabase > SQL Editor.

-- Caja: búsquedas frecuentes por empresa, tipo y fecha
CREATE INDEX IF NOT EXISTS idx_caja_empresa_tipo_fecha ON caja(empresa_id, tipo, fecha DESC);
CREATE INDEX IF NOT EXISTS idx_caja_empresa_cliente ON caja(empresa_id, cliente_nombre);

-- Ventas especializadas: filtros por empresa y mes
CREATE INDEX IF NOT EXISTS idx_vesp_empresa_mes ON ventas_especializadas(empresa_id, mes);
CREATE INDEX IF NOT EXISTS idx_vesp_empresa_vendedor ON ventas_especializadas(empresa_id, vendedor);

-- Ventas y detalle
CREATE INDEX IF NOT EXISTS idx_ventas_empresa ON ventas(empresa_id);
CREATE INDEX IF NOT EXISTS idx_ventas_detalle_venta ON ventas_detalle(venta_id);

-- usuarios_empresas: búsqueda por empresa y rol (para dropdown vendedores)
CREATE INDEX IF NOT EXISTS idx_ue_empresa_rol ON usuarios_empresas(empresa_id, rol, activo);

-- Verificación
SELECT indexname, tablename FROM pg_indexes
WHERE tablename IN ('caja','ventas_especializadas','ventas','ventas_detalle','usuarios_empresas')
  AND indexname LIKE 'idx_%'
ORDER BY tablename, indexname;
