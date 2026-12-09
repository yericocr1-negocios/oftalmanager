-- URGENTE: la política "empresa_access" de usuarios_empresas (SQL 04) consultaba la misma tabla
-- dentro de su condición -> "infinite recursion detected in policy for relation usuarios_empresas".
-- Como TODAS las políticas tenant_access consultan usuarios_empresas, ninguna consulta funcionaba.
-- Solución: las empresas del usuario se obtienen con una función SECURITY DEFINER (no pasa por RLS).
-- Idempotente. Ejecutar después de 01..11.

-- Empresas a las que pertenece el usuario actual (activo). Sin RLS adentro -> sin recursión.
CREATE OR REPLACE FUNCTION mis_empresas()
RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT empresa_id FROM usuarios_empresas WHERE user_id = auth.uid() AND activo = true;
$$;
REVOKE ALL ON FUNCTION mis_empresas() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mis_empresas() TO authenticated;

ALTER TABLE usuarios_empresas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "empresa_access" ON usuarios_empresas;
DROP POLICY IF EXISTS "ue_select" ON usuarios_empresas;
DROP POLICY IF EXISTS "ue_admin_write" ON usuarios_empresas;
DROP POLICY IF EXISTS "ue_platform_admin" ON usuarios_empresas;

-- Leer: tu propia fila (necesario para login/rol) y las de tu equipo
CREATE POLICY "ue_select" ON usuarios_empresas
  FOR SELECT
  USING (user_id = auth.uid() OR empresa_id IN (SELECT mis_empresas()));

-- Crear / editar / quitar miembros: solo el admin de esa empresa
CREATE POLICY "ue_admin_write" ON usuarios_empresas
  FOR ALL
  USING (es_miembro_empresa(empresa_id, true))
  WITH CHECK (es_miembro_empresa(empresa_id, true));

-- Super admin de la plataforma
CREATE POLICY "ue_platform_admin" ON usuarios_empresas
  FOR ALL
  USING (EXISTS (SELECT 1 FROM platform_admins WHERE user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM platform_admins WHERE user_id = auth.uid()));

-- Verificación
SELECT policyname, cmd FROM pg_policies WHERE tablename = 'usuarios_empresas' ORDER BY 1;

-- Sin sesión (anon) estas funciones devuelven vacío / false: así las consultas sin login
-- reciben una lista vacía en vez de un error de permisos.
GRANT EXECUTE ON FUNCTION mis_empresas() TO anon;
GRANT EXECUTE ON FUNCTION es_miembro_empresa(UUID, BOOLEAN) TO anon;
