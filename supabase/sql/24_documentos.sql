-- 24: Módulo DOCUMENTOS (explorador de carpetas y archivos tipo "Mis documentos").
-- Solo PDF e imágenes. Cada empresa ve únicamente sus carpetas y archivos.
-- Idempotente. Ejecutar después del 23.
--
-- Qué hace:
--  1) Tablas documentos_carpetas (carpetas y subcarpetas) y documentos_archivos.
--  2) RLS por módulo "documentos" (el admin siempre puede; a otros roles se les da en Configuración).
--  3) Bucket privado "documentos" en Storage (máx. 20 MB, solo PDF/imágenes), con políticas
--     que solo dejan tocar archivos dentro de la carpeta de la propia empresa ({empresa_id}/...).

-- =====================================================
-- 1. Tablas
-- =====================================================
CREATE TABLE IF NOT EXISTS documentos_carpetas (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id  UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  parent_id   UUID REFERENCES documentos_carpetas(id) ON DELETE CASCADE,
  nombre      TEXT NOT NULL,
  color       TEXT,
  created_by  UUID DEFAULT auth.uid(),
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_doc_carpetas_empresa ON documentos_carpetas(empresa_id, parent_id);

CREATE TABLE IF NOT EXISTS documentos_archivos (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id  UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  carpeta_id  UUID REFERENCES documentos_carpetas(id) ON DELETE CASCADE,  -- NULL = raíz
  nombre      TEXT NOT NULL,
  ruta        TEXT NOT NULL,          -- ruta en Storage: {empresa_id}/{uuid}-{nombre}
  tipo        TEXT,                   -- application/pdf, image/jpeg...
  tamano      BIGINT DEFAULT 0,
  created_by  UUID DEFAULT auth.uid(),
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_doc_archivos_empresa ON documentos_archivos(empresa_id, carpeta_id);

-- =====================================================
-- 2. RLS por módulo
-- =====================================================
ALTER TABLE documentos_carpetas ENABLE ROW LEVEL SECURITY;
ALTER TABLE documentos_archivos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rol_access" ON documentos_carpetas;
CREATE POLICY "rol_access" ON documentos_carpetas FOR ALL TO authenticated
  USING (puede(empresa_id, ARRAY['documentos'])) WITH CHECK (puede(empresa_id, ARRAY['documentos']));

DROP POLICY IF EXISTS "rol_access" ON documentos_archivos;
CREATE POLICY "rol_access" ON documentos_archivos FOR ALL TO authenticated
  USING (puede(empresa_id, ARRAY['documentos'])) WITH CHECK (puede(empresa_id, ARRAY['documentos']));

-- =====================================================
-- 3. Storage: bucket privado + políticas por empresa
-- =====================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('documentos', 'documentos', false, 20971520,
        ARRAY['application/pdf','image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif','image/bmp'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- La primera carpeta de la ruta es el empresa_id; si no es un UUID válido, no hay acceso
CREATE OR REPLACE FUNCTION puede_documento(p_nombre TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_primero TEXT := split_part(p_nombre, '/', 1);
BEGIN
  IF v_primero !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;
  RETURN puede(v_primero::UUID, ARRAY['documentos']);
END;
$$;
REVOKE ALL ON FUNCTION puede_documento(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION puede_documento(TEXT) TO authenticated;

DROP POLICY IF EXISTS "documentos_select" ON storage.objects;
CREATE POLICY "documentos_select" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'documentos' AND puede_documento(name));

DROP POLICY IF EXISTS "documentos_insert" ON storage.objects;
CREATE POLICY "documentos_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documentos' AND puede_documento(name));

DROP POLICY IF EXISTS "documentos_update" ON storage.objects;
CREATE POLICY "documentos_update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'documentos' AND puede_documento(name))
  WITH CHECK (bucket_id = 'documentos' AND puede_documento(name));

DROP POLICY IF EXISTS "documentos_delete" ON storage.objects;
CREATE POLICY "documentos_delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'documentos' AND puede_documento(name));

-- Verificación
SELECT 'tabla documentos_carpetas' AS chequeo, (to_regclass('public.documentos_carpetas') IS NOT NULL)::TEXT AS ok
UNION ALL SELECT 'tabla documentos_archivos', (to_regclass('public.documentos_archivos') IS NOT NULL)::TEXT
UNION ALL SELECT 'bucket documentos', EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'documentos')::TEXT;
