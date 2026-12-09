-- 15: Registra al dueño de la plataforma (administrador de todas las empresas).
-- La cuenta se crea antes en Supabase → Authentication → Users.
-- Idempotente: no duplica si ya está registrado.

INSERT INTO platform_admins (user_id)
SELECT u.id
FROM auth.users u
WHERE u.email = 'oftalmanager1@gmail.com'
  AND NOT EXISTS (SELECT 1 FROM platform_admins pa WHERE pa.user_id = u.id);
