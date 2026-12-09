-- 14: Asigna empresa a 2 pacientes antiguos que quedaron sin empresa_id
-- (creados antes del multi-tenant; nadie los veía por RLS).
-- Ambos pertenecen a Clínica Visión Perú: sus ventas y citas ya están en esa empresa,
-- y en la fecha de creación era la única empresa registrada.
-- Idempotente: solo toca filas que siguen con empresa_id NULL.

UPDATE pacientes
SET empresa_id = 'b2711600-fbf7-4f11-b699-8024e36c7cf5'  -- Clínica Visión Perú
WHERE empresa_id IS NULL
  AND id IN ('edef79bb-4adc-4bdb-af70-11b0056d1e22',      -- Yerico Calle Rubiños
             '825402f7-3c25-4856-8476-94d715c59ca4');     -- Trishell Calle Rubiños
