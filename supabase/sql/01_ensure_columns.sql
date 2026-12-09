-- BLOQUE 1: Asegura que todas las columnas necesarias existen en las tablas.
-- Idempotente: usa IF NOT EXISTS. Ejecutar en Supabase > SQL Editor.

-- =====================================================
-- historias_clinicas
-- =====================================================
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS empresa_id UUID;
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS paciente_id UUID;
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS doctor TEXT;
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS fecha DATE;
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS tipo_prescripcion TEXT;
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS razon_consulta TEXT;
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS sintomatologia TEXT;
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS diagnostico TEXT;
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS tratamiento TEXT;
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS historia_ocular TEXT;
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS historial_familiar TEXT;
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS comentarios TEXT;
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS antecedentes JSONB DEFAULT '[]';
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS otro_antecedente TEXT;
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS adicion_media TEXT;
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS lejos_od JSONB DEFAULT '{}';
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS lejos_oi JSONB DEFAULT '{}';
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS cerca_od JSONB DEFAULT '{}';
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS cerca_oi JSONB DEFAULT '{}';
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS inter_od JSONB DEFAULT '{}';
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS inter_oi JSONB DEFAULT '{}';
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE historias_clinicas ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

-- =====================================================
-- cuentas_pagar
-- =====================================================
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS empresa_id UUID;
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS proveedor TEXT;
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS tipo TEXT;
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS fecha_venta DATE;
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS producto TEXT;
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS total NUMERIC DEFAULT 0;
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS pagado NUMERIC DEFAULT 0;
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS pendiente NUMERIC DEFAULT 0;
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS fecha_vencimiento DATE;
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS estado TEXT DEFAULT 'pendiente';
ALTER TABLE cuentas_pagar ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

-- =====================================================
-- caja (asegura empresa_id para RLS correcto)
-- =====================================================
ALTER TABLE caja ADD COLUMN IF NOT EXISTS empresa_id UUID;

-- Poblar empresa_id en caja desde sedes si falta
UPDATE caja c
SET empresa_id = s.empresa_id
FROM sedes s
WHERE c.sede_id = s.id AND c.empresa_id IS NULL;

-- =====================================================
-- cuotas_pago (agregar paciente_id para enlace directo)
-- =====================================================
ALTER TABLE cuotas_pago ADD COLUMN IF NOT EXISTS paciente_id UUID;
