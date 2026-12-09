-- 16: Borra 1 historia clínica de prueba (22/03/2026) sin paciente ni empresa.
-- No tenía adjuntos ni otros datos que dependieran de ella; nadie podía verla.
-- Idempotente: si ya no existe, no hace nada.

DELETE FROM historias_clinicas
WHERE id = 'c55114d0-60ab-4357-afa3-20dd75563c3e'
  AND paciente_id IS NULL
  AND empresa_id IS NULL;
