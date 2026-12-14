-- Retira del catálogo la propuesta «Curso de Ingreso a la Docencia 2027 | Modelo
-- Educativo 2025»: sus contenidos ahora viven en los tres cursos de la 019.
-- Solo la desactiva (no borra nada) y se aplica una sola vez, para que el
-- administrador pueda reactivarla después si lo necesita.
CREATE TABLE IF NOT EXISTS public.migraciones_aplicadas (
  clave varchar(100) PRIMARY KEY, aplicada_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
WITH nueva AS (
  INSERT INTO public.migraciones_aplicadas (clave) VALUES ('021_retire_docencia_proposal')
  ON CONFLICT DO NOTHING RETURNING clave
)
UPDATE public.cursos SET activo = false
WHERE nombre = 'Curso de Ingreso a la Docencia 2027 | Modelo Educativo 2025'
  AND oferta_provisional AND activo
  AND EXISTS (SELECT 1 FROM nueva);
