-- BLOQUE 3: Roles, login y permisos multi-tenant.
-- Idempotente. Ejecutar en Supabase > SQL Editor después de 01, 02 y 03.

-- =====================================================
-- platform_admins: super admins de la plataforma
-- NO identificados por email hardcodeado en código
-- =====================================================
CREATE TABLE IF NOT EXISTS platform_admins (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);

-- RLS: solo el propio admin puede verse a sí mismo
ALTER TABLE platform_admins ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "self_access" ON platform_admins;
CREATE POLICY "self_access" ON platform_admins
  FOR SELECT USING (user_id = auth.uid());

-- =====================================================
-- Extender usuarios_empresas con perfil del trabajador
-- =====================================================
ALTER TABLE usuarios_empresas ADD COLUMN IF NOT EXISTS nombres   TEXT;
ALTER TABLE usuarios_empresas ADD COLUMN IF NOT EXISTS apellidos TEXT;
ALTER TABLE usuarios_empresas ADD COLUMN IF NOT EXISTS dni       TEXT;
ALTER TABLE usuarios_empresas ADD COLUMN IF NOT EXISTS telefono  TEXT;
ALTER TABLE usuarios_empresas ADD COLUMN IF NOT EXISTS sede_id   UUID;
ALTER TABLE usuarios_empresas ADD COLUMN IF NOT EXISTS estado    TEXT DEFAULT 'activo';
ALTER TABLE usuarios_empresas ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

-- RLS en usuarios_empresas: solo miembros de la misma empresa
ALTER TABLE usuarios_empresas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "empresa_access" ON usuarios_empresas;
CREATE POLICY "empresa_access" ON usuarios_empresas
  FOR ALL
  USING (empresa_id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ));

-- =====================================================
-- Agregar campo permisos a empresas si no existe
-- =====================================================
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS permisos JSONB DEFAULT '{}';
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS activo BOOLEAN DEFAULT true;
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

-- RLS empresas: solo el dueño (admin) puede ver y editar su empresa
ALTER TABLE empresas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tenant_access" ON empresas;
CREATE POLICY "tenant_access" ON empresas
  FOR ALL
  USING (id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ))
  WITH CHECK (id IN (
    SELECT empresa_id FROM usuarios_empresas
    WHERE user_id = auth.uid() AND activo = true
  ));

-- Los platform_admins pueden ver TODAS las empresas
DROP POLICY IF EXISTS "platform_admin_access" ON empresas;
CREATE POLICY "platform_admin_access" ON empresas
  FOR ALL
  USING (EXISTS (
    SELECT 1 FROM platform_admins WHERE user_id = auth.uid()
  ));

-- =====================================================
-- Insertar tu usuario como platform_admin
-- REEMPLAZA el UUID con el user_id real de tu cuenta Supabase
-- (lo encuentras en Authentication > Users en el dashboard)
-- =====================================================
-- INSERT INTO platform_admins (user_id) VALUES ('TU-USER-ID-AQUI')
-- ON CONFLICT (user_id) DO NOTHING;

-- Verificación
SELECT 'platform_admins' as tabla, count(*) FROM platform_admins
UNION ALL
SELECT 'platform_admins_policies', count(*) FROM pg_policies WHERE tablename = 'platform_admins'
UNION ALL
SELECT 'usuarios_empresas_columns', count(*) FROM information_schema.columns WHERE table_name = 'usuarios_empresas' AND column_name IN ('nombres','apellidos','dni','estado');
