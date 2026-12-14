-- Cursos de Ingreso a la Docencia 2027: tres cursos con un video de YouTube por
-- módulo (sesiones 1 a 10 del canal de YES EMS). Se aplica una sola vez.
--   * El curso propuesto «Curso de Ingreso a la Docencia 2027 | Modelo Educativo 2025»
--     se convierte en el Curso 1 si existe y aún no tiene módulos; si no, se crea.
--   * Precio de 200 MXN por curso, sin cupo controlado.
--   * Los módulos quedan como borrador hasta que el administrador cargue su banco
--     de preguntas y los publique desde el constructor de cursos.
DO $$
DECLARE
  admin_id integer;
  categoria_id integer;
  curso_id integer;
  modulo_id integer;
  curso jsonb;
  modulo jsonb;
  n_curso integer;
  n_modulo integer;
  cursos jsonb := $json$[
    {"nombre": "MCCEMS 2025: fundamentos, enfoque y planeación",
     "descripcion": "Conoce el Modelo Educativo 2025 y el Marco Curricular Común de la Educación Media Superior (MCCEMS) desde sus bases: el Humanismo mexicano, la pedagogía crítica y su aplicación en el aula mediante la planeación didáctica, la transversalidad y la evaluación. Es el punto de partida para preparar tu ingreso a la docencia 2027.",
     "horas": 2,
     "modulos": [
       {"titulo": "El Modelo Educativo 2025", "video": "Sesión 1 · Modelo Educativo 2025", "youtube": "3xeG9cSyOQo", "seg": 2224},
       {"titulo": "Humanismo mexicano y pedagogía crítica en el MCCEMS", "video": "Sesión 2 · MCCEMS 2025: pedagogía crítica y Humanismo mexicano", "youtube": "8Rb6uS84On8", "seg": 1241},
       {"titulo": "Planeación didáctica, transversalidad y evaluación", "video": "Sesión 3 · MCCEMS 2025: planeación didáctica, transversalidad y evaluación", "youtube": "_K3TqikTb00", "seg": 3028}
     ]},
    {"nombre": "Acuerdos del MCCEMS, SINBANEM y Marco para la Excelencia",
     "descripcion": "Analiza los documentos que dan forma a la Educación Media Superior: el Acuerdo 21/08/25 del MCCEMS, el acuerdo del SINBANEM y el Marco para la Excelencia en la Enseñanza. Entiende qué establece cada uno y cómo se relaciona con tu práctica docente y con el proceso de admisión.",
     "horas": 2,
     "modulos": [
       {"titulo": "MCCEMS 2025: análisis del Acuerdo 21/08/25", "video": "Sesión 4 · MCCEMS 2025: análisis del Acuerdo 21/08/25", "youtube": "rJv0pgFThCE", "seg": 2383},
       {"titulo": "SINBANEM: el acuerdo del Bachillerato Nacional", "video": "Sesión 5 · SINBANEM", "youtube": "eWD7ItQSEoU", "seg": 1597},
       {"titulo": "Marco para la Excelencia en la Enseñanza en EMS", "video": "Sesión 6 · Marco para la Excelencia en la Enseñanza en EMS", "youtube": "MJdv64zz5TY", "seg": 2104}
     ]},
    {"nombre": "Marco legal y proceso de admisión USICAMM 2027–2028",
     "descripcion": "Prepárate para el proceso de admisión con el marco legal que lo sustenta: la Ley General de Educación, la Ley General de los Derechos de Niñas, Niños y Adolescentes (LGDNNA) y el acuerdo de admisión USICAMM para EMS, con sus requisitos, puntajes y fechas. Cierra con el Marco para la excelencia y los catálogos de cursos de admisión.",
     "horas": 5,
     "modulos": [
       {"titulo": "Ley General de Educación", "video": "Sesión 7 · Ley General de Educación explicada", "youtube": "PY5MpaLzMOM", "seg": 3951},
       {"titulo": "LGDNNA: derechos de niñas, niños y adolescentes", "video": "Sesión 8 · LGDNNA explicada", "youtube": "q2NxlTo_GXU", "seg": 4369},
       {"titulo": "USICAMM 2027–2028: acuerdo de admisión, requisitos, puntajes y fechas", "video": "Sesión 9 · USICAMM 2027–2028: acuerdo de admisión EMS", "youtube": "sBpsLiBKVN8", "seg": 4221},
       {"titulo": "Marco para la excelencia y catálogos de cursos de admisión", "video": "Sesión 10 · Marco para la excelencia y catálogos de cursos USICAMM", "youtube": "f6uxSD_XBq4", "seg": 4930}
     ]}
  ]$json$;
BEGIN
  CREATE TABLE IF NOT EXISTS public.migraciones_aplicadas (
    clave varchar(100) PRIMARY KEY, aplicada_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  IF EXISTS (SELECT 1 FROM public.migraciones_aplicadas WHERE clave = '019_docencia_2027_courses') THEN
    RETURN;
  END IF;

  -- Los módulos y videos registran a su autor; sin administrador se reintenta en el siguiente arranque.
  SELECT id_administrador INTO admin_id FROM public.administradores WHERE activo ORDER BY id_administrador LIMIT 1;
  IF admin_id IS NULL THEN
    RAISE NOTICE '019_docencia_2027_courses: no hay administrador activo; se aplicará en el siguiente arranque.';
    RETURN;
  END IF;

  INSERT INTO public.categorias (nombre, descripcion)
  VALUES ('Formación docente', 'Preparación para el ingreso y la práctica docente en Educación Media Superior.')
  ON CONFLICT (nombre) DO NOTHING;
  SELECT id_categoria INTO categoria_id FROM public.categorias WHERE nombre = 'Formación docente';

  n_curso := 0;
  FOR curso IN SELECT * FROM jsonb_array_elements(cursos) LOOP
    n_curso := n_curso + 1;
    curso_id := NULL;
    IF n_curso = 1 THEN
      SELECT c.id_curso INTO curso_id FROM public.cursos c
      WHERE c.nombre = 'Curso de Ingreso a la Docencia 2027 | Modelo Educativo 2025'
        AND NOT EXISTS (SELECT 1 FROM public.aula_modulos m WHERE m.id_curso = c.id_curso)
      ORDER BY c.id_curso LIMIT 1;
    END IF;

    IF curso_id IS NULL THEN
      INSERT INTO public.cursos (id_categoria, nombre, descripcion, duracion_horas, precio, cupo,
                                 oferta_provisional, duracion_aproximada, cupo_confirmado, activo)
      VALUES (categoria_id, curso->>'nombre', curso->>'descripcion', (curso->>'horas')::int, 200, 100,
              false, true, true, true)
      RETURNING id_curso INTO curso_id;
    ELSE
      UPDATE public.cursos SET id_categoria = categoria_id, nombre = curso->>'nombre',
        descripcion = curso->>'descripcion', duracion_horas = (curso->>'horas')::int, precio = 200,
        oferta_provisional = false, duracion_aproximada = true, cupo_confirmado = true, activo = true
      WHERE id_curso = curso_id;
    END IF;

    n_modulo := 0;
    FOR modulo IN SELECT * FROM jsonb_array_elements(curso->'modulos') LOOP
      n_modulo := n_modulo + 1;
      INSERT INTO public.aula_modulos (id_curso, titulo, descripcion, orden, publicado, creado_por, actualizado_por)
      VALUES (curso_id, modulo->>'titulo', '', n_modulo, false, admin_id, admin_id)
      RETURNING id_modulo INTO modulo_id;
      INSERT INTO public.aula_videos (id_modulo, titulo, descripcion, url, creado_por, tipo_enlace, youtube_id, duracion_seg, posicion)
      VALUES (modulo_id, modulo->>'video', '', 'https://www.youtube.com/watch?v=' || (modulo->>'youtube'), admin_id,
              'video', modulo->>'youtube', (modulo->>'seg')::int, 1);
    END LOOP;

    UPDATE public.cursos SET aula_revision = aula_revision + 1 WHERE id_curso = curso_id;
  END LOOP;

  INSERT INTO public.migraciones_aplicadas (clave) VALUES ('019_docencia_2027_courses');
END $$;
