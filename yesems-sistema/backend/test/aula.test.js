const { revision, modulo, documento, orden, video } = require('../src/utils/aula');
test('valida revisión y no acepta coerción ni desbordamiento', () => {
  expect(revision(0)).toBe(0);
  for (const value of [undefined, null, '1', -1, 1.5, 2147483647]) expect(() => revision(value)).toThrow();
});
test('normaliza módulos y descarta propiedades ajenas', () => {
  expect(modulo({ titulo: ' Tema ', descripcion: ' Resumen ', publicado: true })).toEqual({ titulo: 'Tema', descripcion: 'Resumen' });
  for (const value of [{}, { titulo: ' ' }, { titulo: 'a'.repeat(151) }, { titulo: 'x', descripcion: {} }, { titulo: 'x', descripcion: 'a'.repeat(2001) }]) expect(() => modulo(value)).toThrow();
});
test('valida titulo y descripcion de PDF', () => {
  expect(documento({ titulo: ' Guia ', descripcion: ' Resumen ', revision: 4 })).toEqual({ titulo: 'Guia', descripcion: 'Resumen', tipo: 'documento', principal: null });
  expect(documento({ titulo: 'Manual' })).toEqual({ titulo: 'Manual', descripcion: '', tipo: 'documento', principal: null });
  expect(documento({ titulo: 'Esquema', tipo_material: 'organizador', principal_id: '7' })).toEqual({ titulo: 'Esquema', descripcion: '', tipo: 'organizador', principal: 7 });
  expect(() => documento({ titulo: 'Video', tipo_material: 'video' })).toThrow();
  for (const value of [{}, { titulo: ' ' }, { titulo: 'x'.repeat(151) }, { titulo: 'x', descripcion: 'a'.repeat(1001) }]) expect(() => documento(value)).toThrow();
});
test('el orden requiere IDs únicos y válidos', () => {
  expect(orden(['2', 1])).toEqual([2, 1]);
  for (const value of [null, [], [1, '1'], [0], [-1], ['1x'], Array(101).fill(1)]) expect(() => orden(value)).toThrow();
});
test('video solo acepta enlaces seguros de YouTube con duración y normaliza el ID', () => {
  for (const url of ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30', 'https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/embed/dQw4w9WgXcQ', 'https://youtube.com/shorts/dQw4w9WgXcQ']) {
    expect(video({ titulo: 'Clase', url, duracion_seg: 760, principal_id: '3' })).toMatchObject({
      titulo: 'Clase', principal: 3, tipo_enlace: 'video', youtube_id: 'dQw4w9WgXcQ', duracion_seg: 760, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    });
  }
  for (const url of ['javascript:alert(1)', 'http://youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ',
    'https://usuario@youtu.be/dQw4w9WgXcQ', 'https://example.com/', 'https://youtu.be/abc123', 'https://vimeo.com/123456', 'https://www.youtube.com/watch?v=<script>xx']) {
    expect(() => video({ titulo: 'Clase', url, duracion_seg: 60 })).toThrow();
  }
  for (const duracion_seg of [undefined, 0, -5, 1.5, '60x', 43201]) {
    expect(() => video({ titulo: 'Clase', url: 'https://youtu.be/dQw4w9WgXcQ', duracion_seg })).toThrow();
  }
});
test('presentaciones enlazadas solo de Google Slides o Canva y siempre en modo de inserción', () => {
  expect(video({ titulo: 'OSI', tipo_enlace: 'presentacion', url: 'https://docs.google.com/presentation/d/1AbCdEfGhIjKlMnOpQrStUv/edit#slide=id.p' }))
    .toMatchObject({ tipo_enlace: 'presentacion', url: 'https://docs.google.com/presentation/d/1AbCdEfGhIjKlMnOpQrStUv/embed', youtube_id: null, duracion_seg: null });
  expect(video({ titulo: 'Mapa', tipo_enlace: 'presentacion', url: 'https://www.canva.com/design/DAFabc123/xYz987token/view?utm_source=x' }).url)
    .toBe('https://www.canva.com/design/DAFabc123/xYz987token/view?embed');
  for (const url of ['https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUv/edit', 'https://evil.test/presentation/d/1AbCdEfGhIjKlMnOpQrStUv', 'http://docs.google.com/presentation/d/1AbCdEfGhIjKlMnOpQrStUv/edit']) {
    expect(() => video({ titulo: 'X', tipo_enlace: 'presentacion', url })).toThrow();
  }
  expect(() => video({ titulo: 'X', tipo_enlace: 'audio', url: 'https://youtu.be/dQw4w9WgXcQ', duracion_seg: 5 })).toThrow();
});
