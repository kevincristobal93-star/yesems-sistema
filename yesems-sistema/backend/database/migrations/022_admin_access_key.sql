-- Acceso de administración con clave de administrador y contraseña (sin correo).
-- Las cuentas sin clave reciben una a partir de su correo (si se repite, se le
-- agrega el número de cuenta); el correo sigue sirviendo para entrar, así que
-- nadie queda fuera. Repetirla no cambia nada.
ALTER TABLE public.administradores ADD COLUMN IF NOT EXISTS clave varchar(40);
ALTER TABLE public.administradores ALTER COLUMN email DROP NOT NULL;

WITH base AS (
  SELECT id_administrador,
         left(regexp_replace(lower(split_part(coalesce(email, ''), '@', 1)), '[^a-z0-9._-]', '', 'g'), 30) AS base
  FROM public.administradores WHERE clave IS NULL
), numerada AS (
  SELECT id_administrador, base, row_number() OVER (PARTITION BY base ORDER BY id_administrador) AS n FROM base
)
UPDATE public.administradores a
SET clave = CASE
  WHEN x.n = 1 AND length(x.base) >= 3
   AND NOT EXISTS (SELECT 1 FROM public.administradores o WHERE lower(o.clave) = x.base)
  THEN x.base ELSE 'admin' || a.id_administrador END
FROM numerada x WHERE x.id_administrador = a.id_administrador;

CREATE UNIQUE INDEX IF NOT EXISTS administradores_clave_unique ON public.administradores (lower(clave));
