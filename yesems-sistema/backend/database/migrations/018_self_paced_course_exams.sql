-- Ruta de aprendizaje autogestiva (estilo academia en línea):
--   * Cada módulo tiene contenido numerado (videos de YouTube obligatorios y
--     material de apoyo: infografías, presentaciones y PDF) y un examen propio.
--   * El examen se arma en cada intento con preguntas al azar de un banco del
--     módulo; el intento guarda una copia de sus preguntas para que editar el
--     banco nunca altere calificaciones ya registradas.
--   * El examen final toma preguntas de los bancos de todos los módulos.
BEGIN;

-- Una versión previa (nunca aplicada en producción) tenía un examen único por
-- curso. Si existe vacía se reemplaza; con intentos registrados se detiene.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
               AND table_name='aula_examenes' AND column_name='instrucciones') THEN
    IF EXISTS (SELECT 1 FROM public.aula_examen_intentos) THEN
      RAISE EXCEPTION 'aula_examenes antigua tiene intentos registrados; migrar manualmente.';
    END IF;
    DROP TABLE public.aula_examen_intentos;
    DROP TABLE public.aula_examen_preguntas;
    DROP TABLE public.aula_examenes;
  END IF;
END $$;

-- Enlaces externos: videos de YouTube (obligatorios) y presentaciones
-- publicadas en Google Slides o Canva (apoyo).
ALTER TABLE public.aula_videos
  ADD COLUMN IF NOT EXISTS tipo_enlace varchar(20) NOT NULL DEFAULT 'video',
  ADD COLUMN IF NOT EXISTS youtube_id varchar(11),
  ADD COLUMN IF NOT EXISTS duracion_seg integer,
  ADD COLUMN IF NOT EXISTS posicion integer NOT NULL DEFAULT 0;
ALTER TABLE public.aula_videos DROP CONSTRAINT IF EXISTS aula_videos_tipo_enlace_chk;
ALTER TABLE public.aula_videos ADD CONSTRAINT aula_videos_tipo_enlace_chk
  CHECK (tipo_enlace IN ('video','presentacion'));
ALTER TABLE public.aula_videos DROP CONSTRAINT IF EXISTS aula_videos_duracion_chk;
ALTER TABLE public.aula_videos ADD CONSTRAINT aula_videos_duracion_chk
  CHECK (duracion_seg IS NULL OR duracion_seg BETWEEN 1 AND 43200);

ALTER TABLE public.aula_documentos
  ADD COLUMN IF NOT EXISTS posicion integer NOT NULL DEFAULT 0;

-- Numeración inicial: documentos en su orden actual y después los videos.
WITH contenido AS (
  SELECT 'd' AS tipo, id_documento AS id, id_modulo, 0 AS grupo, orden AS sub FROM public.aula_documentos WHERE activo AND posicion=0
  UNION ALL
  SELECT 'v', id_video, id_modulo, 1, id_video FROM public.aula_videos WHERE activo AND posicion=0
), numerado AS (
  SELECT tipo, id, row_number() OVER (PARTITION BY id_modulo ORDER BY grupo, sub, id)::integer AS n FROM contenido
)
UPDATE public.aula_documentos d SET posicion=n.n FROM numerado n WHERE n.tipo='d' AND d.id_documento=n.id;
WITH contenido AS (
  SELECT 'd' AS tipo, id_documento AS id, id_modulo, 0 AS grupo, orden AS sub FROM public.aula_documentos WHERE activo
  UNION ALL
  SELECT 'v', id_video, id_modulo, 1, id_video FROM public.aula_videos WHERE activo AND posicion=0
), numerado AS (
  SELECT tipo, id, row_number() OVER (PARTITION BY id_modulo ORDER BY grupo, sub, id)::integer AS n FROM contenido
)
UPDATE public.aula_videos v SET posicion=n.n FROM numerado n WHERE n.tipo='v' AND v.id_video=n.id;

-- id_modulo NULL = examen final del curso.
CREATE TABLE IF NOT EXISTS public.aula_examenes (
  id_examen integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id_curso integer NOT NULL REFERENCES public.cursos(id_curso) ON DELETE RESTRICT,
  id_modulo integer REFERENCES public.aula_modulos(id_modulo) ON DELETE RESTRICT,
  titulo varchar(150) NOT NULL CHECK (length(trim(titulo)) > 0),
  introduccion varchar(2000) NOT NULL DEFAULT '',
  preguntas_por_intento smallint NOT NULL CHECK (preguntas_por_intento BETWEEN 1 AND 50),
  minimo_aprobacion smallint NOT NULL DEFAULT 80 CHECK (minimo_aprobacion BETWEEN 1 AND 100),
  publicado boolean NOT NULL DEFAULT false,
  actualizado_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS aula_examenes_modulo_uidx
  ON public.aula_examenes (id_modulo) WHERE id_modulo IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS aula_examenes_final_uidx
  ON public.aula_examenes (id_curso) WHERE id_modulo IS NULL;

-- Banco de preguntas de un examen de módulo. La fuente (video o documento)
-- permite recomendar qué repasar cuando el alumno falla.
CREATE TABLE IF NOT EXISTS public.aula_preguntas (
  id_pregunta integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id_examen integer NOT NULL REFERENCES public.aula_examenes(id_examen) ON DELETE RESTRICT,
  id_video integer REFERENCES public.aula_videos(id_video) ON DELETE SET NULL,
  id_documento integer REFERENCES public.aula_documentos(id_documento) ON DELETE SET NULL,
  pregunta varchar(1000) NOT NULL CHECK (length(trim(pregunta)) > 0),
  opciones jsonb NOT NULL CHECK (jsonb_typeof(opciones) = 'array' AND jsonb_array_length(opciones) BETWEEN 2 AND 6),
  indice_correcto smallint NOT NULL CHECK (indice_correcto >= 0),
  activa boolean NOT NULL DEFAULT true,
  creado_at timestamptz NOT NULL DEFAULT now(),
  actualizado_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT aula_preguntas_indice_chk CHECK (indice_correcto < jsonb_array_length(opciones)),
  CONSTRAINT aula_preguntas_una_fuente_chk CHECK (id_video IS NULL OR id_documento IS NULL)
);
CREATE INDEX IF NOT EXISTS aula_preguntas_examen_idx ON public.aula_preguntas (id_examen) WHERE activa;

-- preguntas: copia de lo que vio el alumno (texto, opciones ya revueltas,
-- índice correcto y fuente). Un intento sin enviado_at está en curso.
CREATE TABLE IF NOT EXISTS public.aula_examen_intentos (
  id_intento bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id_inscripcion integer NOT NULL REFERENCES public.inscripciones(id_inscripcion) ON DELETE RESTRICT,
  id_examen integer NOT NULL REFERENCES public.aula_examenes(id_examen) ON DELETE RESTRICT,
  numero smallint NOT NULL CHECK (numero > 0),
  preguntas jsonb NOT NULL CHECK (jsonb_typeof(preguntas) = 'array'),
  respuestas jsonb,
  correctas smallint,
  calificacion smallint CHECK (calificacion BETWEEN 0 AND 100),
  aprobado boolean,
  iniciado_at timestamptz NOT NULL DEFAULT now(),
  enviado_at timestamptz,
  CONSTRAINT aula_intentos_cierre_chk CHECK ((enviado_at IS NULL) = (calificacion IS NULL) AND (enviado_at IS NULL) = (aprobado IS NULL)),
  UNIQUE (id_inscripcion, id_examen, numero)
);
-- Un solo examen abierto por inscripción: mientras exista, el material se bloquea.
CREATE UNIQUE INDEX IF NOT EXISTS aula_intentos_abierto_uidx
  ON public.aula_examen_intentos (id_inscripcion) WHERE enviado_at IS NULL;
CREATE INDEX IF NOT EXISTS aula_intentos_examen_idx
  ON public.aula_examen_intentos (id_inscripcion, id_examen, numero DESC);

-- Avance real de cada video. segundos_vistos solo crece al ritmo del reloj
-- del servidor, así que adelantar el video no suma tiempo.
CREATE TABLE IF NOT EXISTS public.aula_video_progreso (
  id_inscripcion integer NOT NULL REFERENCES public.inscripciones(id_inscripcion) ON DELETE RESTRICT,
  id_video integer NOT NULL REFERENCES public.aula_videos(id_video) ON DELETE RESTRICT,
  segundos_vistos integer NOT NULL DEFAULT 0 CHECK (segundos_vistos >= 0),
  ultimo_latido_at timestamptz NOT NULL DEFAULT now(),
  visto_at timestamptz,
  PRIMARY KEY (id_inscripcion, id_video)
);

COMMIT;
