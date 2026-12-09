-- 17: Guarda el correo de cada miembro del equipo en usuarios_empresas.
-- La app no puede leer auth.users, así que la lista del equipo en Configuración
-- no mostraba a nadie. Los colaboradores nuevos se crean con la Edge Function
-- "colaboradores", que llena este campo.
-- Idempotente.

ALTER TABLE usuarios_empresas ADD COLUMN IF NOT EXISTS email TEXT;

UPDATE usuarios_empresas ue
SET email = u.email
FROM auth.users u
WHERE u.id = ue.user_id
  AND ue.email IS DISTINCT FROM u.email;
