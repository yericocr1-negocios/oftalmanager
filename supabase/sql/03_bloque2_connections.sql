-- BLOQUE 2: Columnas para conexiones entre módulos.
-- Idempotente. Ejecutar en Supabase > SQL Editor después de 01 y 02.

-- paciente_id en caja para enlazar movimientos con cliente
ALTER TABLE caja ADD COLUMN IF NOT EXISTS paciente_id UUID;

-- Índice para buscar caja por paciente (performance)
CREATE INDEX IF NOT EXISTS idx_caja_paciente_id ON caja(paciente_id);
CREATE INDEX IF NOT EXISTS idx_cuotas_paciente_id ON cuotas_pago(paciente_id);
CREATE INDEX IF NOT EXISTS idx_cuentas_pagar_empresa_id ON cuentas_pagar(empresa_id);

-- Migrar cuotas_pago existentes: llenar paciente_id donde cliente_nombre coincida
-- (solo asigna cuando el match es único para evitar errores)
UPDATE cuotas_pago cp
SET paciente_id = p.id
FROM pacientes p
WHERE cp.paciente_id IS NULL
  AND cp.empresa_id = p.empresa_id
  AND LOWER(cp.cliente_nombre) = LOWER(p.nombres || ' ' || p.apellidos)
  AND (
    SELECT COUNT(*) FROM pacientes p2
    WHERE p2.empresa_id = p.empresa_id
      AND LOWER(p2.nombres || ' ' || p2.apellidos) = LOWER(cp.cliente_nombre)
  ) = 1;
