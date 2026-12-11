const { examenConfig, pregunta, preguntasLote, respuestasIntento, latido, ordenContenido } = require('../src/utils/aula');
const { _internals: { elegir, repartir, barajar } } = require('../src/models/aula-ruta.model');

test('configuración de examen: introducción libre, preguntas por intento y mínimo', () => {
  expect(examenConfig({ titulo: ' Examen 1 ', introduccion: ' Repasa los videos. ', preguntas_por_intento: 10, minimo_aprobacion: 80, publicado: false }))
    .toEqual({ titulo: 'Examen 1', introduccion: 'Repasa los videos.', preguntas_por_intento: 10, minimo_aprobacion: 80, publicado: false, final: false });
  for (const body of [
    { titulo: '', preguntas_por_intento: 10, minimo_aprobacion: 80, publicado: false },
    { titulo: 'X', preguntas_por_intento: 0, minimo_aprobacion: 80, publicado: false },
    { titulo: 'X', preguntas_por_intento: 51, minimo_aprobacion: 80, publicado: false },
    { titulo: 'X', preguntas_por_intento: 10, minimo_aprobacion: 101, publicado: false },
    { titulo: 'X', preguntas_por_intento: 10, minimo_aprobacion: 80, publicado: 'true' },
    { titulo: 'X', introduccion: 'a'.repeat(2001), preguntas_por_intento: 10, minimo_aprobacion: 80, publicado: false },
  ]) expect(() => examenConfig(body)).toThrow();
});

test('preguntas del banco: opciones distintas, respuesta marcada y fuente opcional', () => {
  expect(pregunta({ pregunta: ' ¿2 + 2? ', opciones: [' 3 ', '4'], indice_correcto: 1, fuente: { tipo: 'video', id: '7' } }))
    .toEqual({ pregunta: '¿2 + 2?', opciones: ['3', '4'], indice_correcto: 1, fuente: { tipo: 'video', id: 7 } });
  expect(pregunta({ pregunta: 'Q', opciones: ['a', 'b'], indice_correcto: 0 }).fuente).toBeNull();
  for (const body of [
    { pregunta: '', opciones: ['a', 'b'], indice_correcto: 0 },
    { pregunta: 'Q', opciones: ['a'], indice_correcto: 0 },
    { pregunta: 'Q', opciones: ['a', 'A'], indice_correcto: 0 },
    { pregunta: 'Q', opciones: ['a', 'b'], indice_correcto: 2 },
    { pregunta: 'Q', opciones: ['a', ''], indice_correcto: 0 },
    { pregunta: 'Q', opciones: Array.from({ length: 7 }, (_, i) => `o${i}`), indice_correcto: 0 },
    { pregunta: 'Q', opciones: ['a', 'b'], indice_correcto: 0, fuente: { tipo: 'examen', id: 1 } },
  ]) expect(() => pregunta(body)).toThrow();
  expect(() => preguntasLote({ preguntas: [{ pregunta: 'Q', opciones: ['a', 'b'], indice_correcto: 0 }, { pregunta: '', opciones: [] }] }))
    .toThrow(/Pregunta 2/);
});

test('respuestas, latidos de video y orden de contenido rechazan datos manipulados', () => {
  expect(respuestasIntento({ respuestas: [0, 3, 1] })).toEqual([0, 3, 1]);
  for (const body of [{}, { respuestas: [] }, { respuestas: { 0: 1 } }, { respuestas: [0, 6] }, { respuestas: [0, 1.5] }, { respuestas: Array(51).fill(0) }]) {
    expect(() => respuestasIntento(body)).toThrow();
  }
  expect(latido({ segundos: 10.7 })).toBe(10);
  for (const body of [{}, { segundos: -1 }, { segundos: 61 }, { segundos: 'x' }]) expect(() => latido(body)).toThrow();
  expect(ordenContenido([{ tipo: 'video', id: '2' }, { tipo: 'documento', id: 2 }])).toEqual([{ tipo: 'video', id: 2 }, { tipo: 'documento', id: 2 }]);
  for (const items of [[], [{ tipo: 'video', id: 1 }, { tipo: 'video', id: '1' }], [{ tipo: 'examen', id: 1 }]]) expect(() => ordenContenido(items)).toThrow();
});

test('cada intento prefiere preguntas que no salieron en el intento anterior', () => {
  const banco = Array.from({ length: 30 }, (_, i) => ({ id_pregunta: i + 1 }));
  const primero = elegir(banco, 10, new Set());
  expect(new Set(primero.map(q => q.id_pregunta)).size).toBe(10);
  const segundo = elegir(banco, 10, new Set(primero.map(q => q.id_pregunta)));
  expect(segundo.filter(q => primero.includes(q))).toHaveLength(0);
  // Si el banco no alcanza, completa con repetidas en vez de quedarse corto.
  const corto = elegir(banco.slice(0, 12), 10, new Set(primero.map(q => q.id_pregunta)));
  expect(corto).toHaveLength(10);
});

test('el examen final reparte preguntas entre módulos de forma pareja', () => {
  expect(repartir(20, [30, 30])).toEqual([10, 10]);
  expect(repartir(20, [30, 30, 30])).toEqual([7, 7, 6]);
  expect(repartir(20, [3, 30])).toEqual([3, 17]);
  expect(repartir(20, [5, 5])).toEqual([5, 5]);
});

test('barajar conserva los elementos y no modifica el original', () => {
  const original = [1, 2, 3, 4, 5];
  const copy = barajar(original);
  expect(original).toEqual([1, 2, 3, 4, 5]);
  expect([...copy].sort()).toEqual(original);
});
