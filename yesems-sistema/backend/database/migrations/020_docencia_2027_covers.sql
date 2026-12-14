-- Clave de catálogo de los cursos de Ingreso a la Docencia 2027 (019): el sitio
-- la usa para mostrar su portada. Solo asigna la clave si el curso no tiene una
-- y ningún otro curso la usa; repetirla no cambia nada.
UPDATE public.cursos c SET catalogo_clave = v.clave
FROM (VALUES
  ('MCCEMS 2025: fundamentos, enfoque y planeación', 'docencia-2027-mccems'),
  ('Acuerdos del MCCEMS, SINBANEM y Marco para la Excelencia', 'docencia-2027-acuerdos'),
  ('Marco legal y proceso de admisión USICAMM 2027–2028', 'docencia-2027-usicamm')
) AS v(nombre, clave)
WHERE c.nombre = v.nombre AND c.catalogo_clave IS NULL
  AND c.id_curso = (SELECT min(x.id_curso) FROM public.cursos x WHERE x.nombre = v.nombre)
  AND NOT EXISTS (SELECT 1 FROM public.cursos o WHERE o.catalogo_clave = v.clave);
