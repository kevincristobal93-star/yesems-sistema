const enabled = process.env.YES_EMS_ISOLATED_TEST === '1' && process.env.NODE_ENV === 'test'
  && process.env.TEST_DATABASE_URL && process.env.DATABASE_URL === process.env.TEST_DATABASE_URL;
const integration = enabled ? describe : describe.skip;
integration('Aula virtual: permisos, edición y publicación en PostgreSQL aislado', () => {
  let pool, server, origin, admin, alumno, other, userId, course, enrollment, state, publicImageId;
  async function api(path, method = 'GET', body, token = admin, status = 200) {
    const res = await fetch(`${origin}/api/aula${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await res.json();
    expect({ status: res.status, ...(res.status >= 500 ? { data } : {}) }).toEqual({ status });
    expect(res.headers.get('cache-control')).toBe('no-store');
    return data;
  }
  async function upload(path, fields, file, token = admin, status = 201, method = 'POST') {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
    if (file) form.append('archivo', new Blob([file.bytes], { type: file.type || 'application/pdf' }), file.name || 'material.pdf');
    const response = await fetch(`${origin}/api/aula${path}`, { method, headers: { Authorization: `Bearer ${token}` }, body: form });
    const data = await response.json();
    expect(response.status).toBe(status); expect(response.headers.get('cache-control')).toBe('no-store'); return data;
  }
  beforeAll(async () => {
    const url = new URL(process.env.TEST_DATABASE_URL);
    if (url.hostname !== '127.0.0.1' || url.pathname !== '/yesems_progress_test') throw Error('Solo base temporal.');
    pool = require('../src/config/db');
    await require('../src/config/run-migrations').runStartupMigrations();
    const jwt = require('jsonwebtoken');
    const sign = data => jwt.sign(data, process.env.JWT_SECRET, { expiresIn: '1h' });
    const a = (await pool.query("INSERT INTO administradores(nombre,apellido,email,password_hash) VALUES ('Aula','Prueba','aula-admin@example.test','test-only') RETURNING id_administrador")).rows[0]; admin = sign(a);
    for (const email of ['aula-user@example.test', 'aula-other@example.test']) {
      const u = (await pool.query("INSERT INTO usuarios(nombre,apellido,email) VALUES ('Aula','Prueba',$1) RETURNING id_usuario", [email])).rows[0];
      if (!alumno) { userId = u.id_usuario; alumno = sign(u); } else other = sign(u);
    }
    const cat = (await pool.query("INSERT INTO categorias(nombre) VALUES ('Aula prueba') RETURNING id_categoria")).rows[0].id_categoria;
    course = (await pool.query("INSERT INTO cursos(id_categoria,nombre,duracion_horas,precio,cupo) VALUES ($1,'Aula de prueba',60,1000,10) RETURNING id_curso", [cat])).rows[0].id_curso;
    enrollment = (await pool.query("INSERT INTO inscripciones(id_usuario,id_curso,monto_total,estado) VALUES ($1,$2,1000,'confirmada') RETURNING id_inscripcion", [userId, course])).rows[0].id_inscripcion;
    const app = require('../src/app');
    app.use(require('express').static(require('path').resolve(__dirname, '../../frontend')));
    server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); origin = `http://127.0.0.1:${server.address().port}`;
  }, 60000);
  afterAll(async () => { if (server) { server.closeIdleConnections(); await new Promise(resolve => server.close(resolve)); } if (pool) await pool.end(); });
  test('solo administradores pueden crear y consultar borradores', async () => {
    await api('/admin/cursos', 'GET', null, null, 401);
    await api('/admin/cursos', 'GET', null, alumno, 403);
    state = await api(`/admin/cursos/${course}`);
    state = await api(`/admin/cursos/${course}/modulos`, 'POST', { revision: 0, titulo: 'Borrador privado', publicado: true }, admin, 201);
    expect(state.modulos[0].publicado).toBe(false);
    state = await api(`/admin/cursos/${course}/modulos`, 'POST', { revision: 1, titulo: '<img src=x onerror=alert(1)>', descripcion: 'Texto seguro' }, admin, 201);
    expect(state.curso.aula_revision).toBe(2);
    const courses = await api('/admin/cursos');
    expect(courses.cursos.find(item => Number(item.id_curso) === course)).toMatchObject({ modulos: 2, publicados: 0, documentos: 0, videos: 0, materiales_publicados: 0 });
  });
  test('publicar y ordenar con protección contra cambios concurrentes', async () => {
    const ids = state.modulos.map(m => m.id_modulo).reverse();
    await api(`/admin/cursos/${course}/orden`, 'PUT', { revision: 0, modulos: ids }, admin, 409);
    await api(`/admin/cursos/${course}/orden`, 'PUT', { revision: 2, modulos: [ids[0]] }, admin, 400);
    await api(`/admin/cursos/${course}/orden`, 'PUT', { revision: 2, modulos: [ids[0], ids[0]] }, admin, 400);
    state = await api(`/admin/cursos/${course}/orden`, 'PUT', { revision: 2, modulos: ids });
    expect(state.modulos.map(m => m.id_modulo)).toEqual(ids);
    await api(`/admin/cursos/${course}/modulos/${ids[0]}/publicacion`, 'PATCH', { revision: 3, publicado: true }, admin, 409);
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
    state = await upload(`/admin/cursos/${course}/modulos/${ids[0]}/documentos`, { revision: 3, titulo: 'Manual de prueba', descripcion: 'Material inicial' }, { bytes: pdf });
    state = await api(`/admin/cursos/${course}/modulos/${ids[0]}/publicacion`, 'PATCH', { revision: 4, publicado: true });
    await api(`/admin/cursos/${course}/modulos/2147483647`, 'PUT', { revision: 5, titulo: 'Ajeno' }, admin, 404);
    const body = { revision: 5, titulo: 'Edicion concurrente' };
    const results = await Promise.all([1, 2].map(() => fetch(`${origin}/api/aula/admin/cursos/${course}/modulos/${ids[1]}`, { method: 'PUT', headers: { Authorization: `Bearer ${admin}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })));
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    await Promise.all(results.map(r => r.text()));
    state = await api(`/admin/cursos/${course}/modulos/${ids[1]}/archivo`, 'PATCH', { revision: 6, archivado: true });
    expect(state.modulos.find(m => m.id_modulo === ids[1]).archivado_at).toBeTruthy();
    state = await api(`/admin/cursos/${course}/modulos/${ids[1]}/archivo`, 'PATCH', { revision: 7, archivado: false });
    expect(state.modulos.find(m => m.id_modulo === ids[1]).archivado_at).toBeNull();
  });
  test('exige propiedad, curso activo y pago completo aprobado; oculta borradores', async () => {
    await api(`/mia/${enrollment}`, 'GET', null, other, 404);
    await api(`/mia/${enrollment}`, 'GET', null, alumno, 403);
    await pool.query("INSERT INTO pagos(id_inscripcion,monto,metodo_pago,estado) VALUES ($1,500,'efectivo','completado'),($1,500,'transferencia','pendiente')", [enrollment]);
    await api(`/mia/${enrollment}`, 'GET', null, alumno, 403);
    await pool.query("UPDATE pagos SET estado='completado' WHERE id_inscripcion=$1", [enrollment]);
    const data = await api(`/mia/${enrollment}`, 'GET', null, alumno);
    expect(data.modulos).toHaveLength(1); expect(JSON.stringify(data)).not.toContain('Edición concurrente');
    expect(data.progreso).toEqual({ completados: 0, total: 1, porcentaje: 0 });
    const moduleId = data.modulos[0].id_modulo;
    expect(moduleId).toBeTruthy();
    // El avance ya no se marca a mano: un módulo se completa al aprobar su examen.
    expect(data.modulos[0]).toMatchObject({ numero: 1, estado: 'en_curso', completado: false, examen: null });
    expect(data.modulos[0].contenido[0]).toMatchObject({ numero: '1.1.', tipo: 'pdf', disponible: true });
    expect((await fetch(`${origin}/api/aula/mia/${enrollment}/modulos/${moduleId}/progreso`, { method: 'PATCH', headers: { Authorization: `Bearer ${alumno}`, 'Content-Type': 'application/json' }, body: '{"completado":true}' })).status).toBe(404);
    await pool.query("UPDATE inscripciones SET estado='cancelada' WHERE id_inscripcion=$1", [enrollment]);
    await api(`/mia/${enrollment}`, 'GET', null, alumno, 403);
    await pool.query("UPDATE inscripciones SET estado='confirmada' WHERE id_inscripcion=$1", [enrollment]);
    await pool.query('UPDATE cursos SET activo=false WHERE id_curso=$1', [course]);
    await api(`/mia/${enrollment}`, 'GET', null, alumno, 403);
    await api(`/admin/cursos/${course}/modulos`, 'POST', { revision: 8, titulo: 'No permitido' }, admin, 409);
    await pool.query('UPDATE cursos SET activo=true WHERE id_curso=$1', [course]);
    await pool.query('UPDATE usuarios SET activo=false WHERE id_usuario=$1', [userId]);
    await api(`/mia/${enrollment}`, 'GET', null, alumno, 401);
    await pool.query('UPDATE usuarios SET activo=true WHERE id_usuario=$1', [userId]);
  });
  test('solo administración carga PDF y el alumno autorizado recibe únicamente material publicado', async () => {
    state = await api(`/admin/cursos/${course}`);
    const published = state.modulos.find(m => m.publicado);
    const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
    await upload(`/admin/cursos/${course}/modulos/${published.id_modulo}/documentos`, { revision: state.curso.aula_revision, titulo: 'Guía inicial' }, { bytes: validPdf }, alumno, 403);
    state = await upload(`/admin/cursos/${course}/modulos/${published.id_modulo}/documentos`, { revision: state.curso.aula_revision, titulo: 'Guía inicial' }, { bytes: validPdf });
    const document = state.modulos.find(m => m.id_modulo === published.id_modulo).documentos.find(d => d.titulo === 'Guía inicial');
    expect(document).toBeDefined();
    await upload(`/admin/cursos/${course}/modulos/${published.id_modulo}/documentos`, { revision: state.curso.aula_revision, titulo: 'No permitido' }, { bytes: Buffer.from('MZ'), type: 'application/octet-stream', name: 'programa.exe' }, admin, 400);
    const unauthorized = await fetch(`${origin}/api/aula/mia/${enrollment}/documentos/${document.id_documento}`, { headers: { Authorization: `Bearer ${other}` } });
    expect(unauthorized.status).toBe(404);
    const allowed = await fetch(`${origin}/api/aula/mia/${enrollment}/documentos/${document.id_documento}`, { headers: { Authorization: `Bearer ${alumno}` } });
    expect(allowed.status).toBe(200); expect(allowed.headers.get('content-type')).toContain('application/pdf'); expect(Buffer.from(await allowed.arrayBuffer())).toEqual(validPdf);
    const replacement = Buffer.from('%PDF-1.4\n1 0 obj\n<</Version 2>>\nendobj\n%%EOF\n');
    await upload(`/admin/cursos/${course}/documentos/${document.id_documento}`, { revision: state.curso.aula_revision, titulo: 'Guía nueva' }, { bytes: replacement }, alumno, 403, 'PUT');
    state = await upload(`/admin/cursos/${course}/documentos/${document.id_documento}`, { revision: state.curso.aula_revision, titulo: 'Guía nueva' }, { bytes: replacement }, admin, 200, 'PUT');
    const current = state.modulos.find(m => m.id_modulo === published.id_modulo).documentos.find(d => d.titulo === 'Guía nueva');
    expect(current).toBeDefined();
    expect(current.id_documento).not.toBe(document.id_documento);
    const history = await api(`/admin/cursos/${course}/historial-pdf`);
    expect(history.documentos.find(d => d.id_documento === document.id_documento)).toMatchObject({ activo: false, reemplazado_por: current.id_documento });
    expect(history.documentos.find(d => d.id_documento === current.id_documento)).toMatchObject({ activo: true, reemplaza_id: document.id_documento });
    expect(JSON.stringify(history)).not.toContain('archivo_url');
    const old = await fetch(`${origin}/api/aula/mia/${enrollment}/documentos/${document.id_documento}`, { headers: { Authorization: `Bearer ${alumno}` } });
    expect(old.status).toBe(404);
    const fresh = await fetch(`${origin}/api/aula/mia/${enrollment}/documentos/${current.id_documento}`, { headers: { Authorization: `Bearer ${alumno}` } });
    expect(fresh.status).toBe(200); expect(Buffer.from(await fresh.arrayBuffer())).toEqual(replacement);
    state = await api(`/admin/cursos/${course}/modulos/${published.id_modulo}/publicacion`, 'PATCH', { revision: state.curso.aula_revision, publicado: false });
    const hidden = await fetch(`${origin}/api/aula/mia/${enrollment}/documentos/${current.id_documento}`, { headers: { Authorization: `Bearer ${alumno}` } });
    expect(hidden.status).toBe(404);
    state = await api(`/admin/cursos/${course}/modulos/${published.id_modulo}/publicacion`, 'PATCH', { revision: state.curso.aula_revision, publicado: true });
    state = await api(`/admin/cursos/${course}/documentos/${current.id_documento}`, 'DELETE', { revision: state.curso.aula_revision });
    expect(state.modulos.flatMap(m => m.documentos).some(d => d.id_documento === current.id_documento)).toBe(false);
    expect((await pool.query('SELECT activo FROM aula_documentos WHERE id_documento=$1', [current.id_documento])).rows[0].activo).toBe(false);
  });
  test('migración repetible y sin alterar actividades ni constancias', async () => {
    const before = await api(`/admin/cursos/${course}`);
    const sql = await require('fs/promises').readFile(require('path').resolve(__dirname, '../database/migrations/010_classroom_modules.sql'), 'utf8');
    const documents = await require('fs/promises').readFile(require('path').resolve(__dirname, '../database/migrations/011_classroom_documents.sql'), 'utf8');
    const versions = await require('fs/promises').readFile(require('path').resolve(__dirname, '../database/migrations/012_classroom_document_versions.sql'), 'utf8');
    const progressArchive = await require('fs/promises').readFile(require('path').resolve(__dirname, '../database/migrations/013_classroom_progress_archive.sql'), 'utf8');
    const publicGallery = await require('fs/promises').readFile(require('path').resolve(__dirname, '../database/migrations/014_course_gallery.sql'), 'utf8');
    const organization = await require('fs/promises').readFile(require('path').resolve(__dirname, '../database/migrations/015_classroom_material_organization.sql'), 'utf8');
    const learningPath = await require('fs/promises').readFile(require('path').resolve(__dirname, '../database/migrations/018_self_paced_course_exams.sql'), 'utf8');
    await pool.query(sql); await pool.query(sql); await pool.query(documents); await pool.query(documents); await pool.query(versions); await pool.query(versions); await pool.query(progressArchive); await pool.query(progressArchive); await pool.query(publicGallery); await pool.query(publicGallery); await pool.query(organization); await pool.query(organization); await pool.query(learningPath); await pool.query(learningPath);
    expect(await api(`/admin/cursos/${course}`)).toEqual(before);
    expect((await pool.query('SELECT count(*)::int AS n FROM curso_actividades WHERE id_curso=$1', [course])).rows[0].n).toBe(0);
    expect((await pool.query('SELECT count(*)::int AS n FROM constancias WHERE id_inscripcion=$1', [enrollment])).rows[0].n).toBe(0);
  });
  test('galería pública: solo administración publica imágenes, sin exponer archivos privados', async () => {
    const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/ZK0AAAAASUVORK5CYII=', 'base64');
    const send = async token => {
      const body = new FormData(); body.append('titulo', 'Vista de impresión 3D');
      body.append('archivo', new Blob([bytes], { type: 'image/png' }), 'presentacion.png');
      return fetch(`${origin}/api/cursos/${course}/imagenes`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body });
    };
    expect((await send(alumno)).status).toBe(403);
    const created = await send(admin);
    expect(created.status).toBe(201);
    publicImageId = (await created.json()).imagenes[0].id_imagen;
    const catalog = await (await fetch(`${origin}/api/cursos`)).json();
    const listed = catalog.cursos.find(item => item.id_curso === course);
    expect(listed.imagenes_publicas).toEqual([{ id_imagen: publicImageId, titulo: 'Vista de impresión 3D' }]);
    expect(JSON.stringify(listed)).not.toContain('archivo_url');
    const image = await fetch(`${origin}/api/cursos/${course}/imagenes/${publicImageId}`);
    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toContain('image/png');
    expect(image.headers.get('content-disposition')).toContain('inline');
    expect(Buffer.from(await image.arrayBuffer())).toEqual(bytes);
    expect(JSON.stringify(listed)).not.toContain('Manual de prueba');
    expect((await fetch(`${origin}/api/cursos/${course}/imagenes/2147483647`)).status).toBe(404);
  });
  test('catálogo público: ficha con galería a un lado y datos del curso al otro', async () => {
    const browser = await require('./helpers/browser-client').startBrowser(origin);
    try {
      await browser.navigate(`${origin}/cursos.html`);
      await browser.waitFor(`document.querySelector('[data-course-details="${course}"]')`);
      await browser.click(`[data-course-details="${course}"]`);
      await browser.waitFor(`document.querySelector('.course-detail-dialog[open] .course-detail-photo')?.complete`);
      expect(await browser.evaluate(`document.querySelector('.course-detail-photo').naturalWidth > 0`)).toBe(true);
      expect(await browser.evaluate(`document.querySelector('.course-detail-layout') !== null && document.querySelector('.course-detail-facts').textContent.includes('$1,000.00')`)).toBe(true);
      await browser.viewport(390, 844);
      expect(await browser.evaluate(`document.querySelector('.course-detail-dialog').scrollWidth <= document.querySelector('.course-detail-dialog').clientWidth`)).toBe(true);
      expect(browser.errors).toEqual([]);
    } finally { await browser.close(); }
  }, 90000);
  test('retirar una imagen pública no da acceso a documentos privados ni borra el archivo histórico', async () => {
    const url = `${origin}/api/cursos/${course}/imagenes/${publicImageId}`;
    expect((await fetch(url, { method: 'DELETE', headers: { Authorization: `Bearer ${alumno}` } })).status).toBe(403);
    const hidden = await fetch(url, { method: 'DELETE', headers: { Authorization: `Bearer ${admin}` } });
    expect(hidden.status).toBe(200);
    expect((await hidden.json()).imagenes).toEqual([]);
    expect((await fetch(url)).status).toBe(404);
    expect((await pool.query('SELECT activo FROM curso_imagenes_publicas WHERE id_imagen=$1', [publicImageId])).rows[0].activo).toBe(false);
  });
  test('navegador: constructor del curso, texto seguro, aula del alumno y resumen en Mi panel', async () => {
    const browser = await require('./helpers/browser-client').startBrowser(origin);
    const panelIdle = `document.querySelector('#panel').getAttribute('aria-busy') !== 'true'`;
    try {
      await browser.navigate(`${origin}/admin-aula.html`);
      await browser.evaluate(`localStorage.setItem('yesems_admin_token', ${JSON.stringify(admin)}); localStorage.setItem('yesems_token', ${JSON.stringify(alumno)})`);
      await browser.navigate(`${origin}/admin-aula.html?curso=${course}`);
      const initial = (await api(`/admin/cursos/${course}`)).modulos.filter(m => !m.archivado_at).length;
      await browser.waitFor(`document.querySelectorAll('#tree .builder-module').length === ${initial}`, 'árbol del curso');
      expect(await browser.evaluate(`document.querySelector('#courses').value`)).toBe(String(course));
      // El título con HTML se muestra como texto, nunca como etiqueta.
      expect(await browser.evaluate(`document.querySelectorAll('#tree img, #panel img').length`)).toBe(0);
      expect(await browser.evaluate(`document.querySelector('#tree').textContent.includes('<img src=x onerror=alert(1)>')`)).toBe(true);

      await browser.click('#tree .builder-add--module');
      await browser.fill('#panel .builder-form input', 'Módulo desde navegador');
      await browser.fill('#panel .builder-form textarea', 'Descripción de prueba');
      await browser.click('#panel .builder-form button[type=submit]');
      await browser.waitFor(`document.querySelectorAll('#tree .builder-module').length === ${initial + 1} && document.querySelector('#panel h2').textContent === 'Módulo desde navegador'`, 'módulo creado');
      await browser.fill('#panel .builder-form textarea', 'Descripción revisada');
      await browser.click('#panel .builder-form button[type=submit]');
      await browser.waitFor(panelIdle);
      let current = await api(`/admin/cursos/${course}`);
      const created = current.modulos.find(m => m.titulo === 'Módulo desde navegador');
      expect(await browser.evaluate(`document.querySelector('#panel textarea').value`)).toBe('Descripción revisada');
      expect(created).toMatchObject({ descripcion: 'Descripción revisada', publicado: false });

      // Video de YouTube: sin acceso a YouTube en la prueba, la duración se escribe a mano.
      await browser.evaluate(`[...document.querySelectorAll('#tree .builder-module')].at(-1).querySelector('.builder-add').click()`);
      await browser.waitFor(`document.querySelectorAll('#panel .builder-card').length === 4`, 'tipos de contenido');
      await browser.click('#panel .builder-card');
      await browser.fill('#panel input[type=url]', 'https://youtu.be/dQw4w9WgXcQ');
      await browser.fill('#panel .builder-form input', 'Video desde navegador');
      await browser.fill('#panel .builder-input-short', '2:05');
      await browser.click('#panel .builder-form button[type=submit]');
      await browser.waitFor(`document.querySelector('#panel h2').textContent.endsWith('Video desde navegador')`, 'video agregado');
      current = await api(`/admin/cursos/${course}`);
      expect(current.modulos.find(m => m.id_modulo === created.id_modulo).videos[0]).toMatchObject({ youtube_id: 'dQw4w9WgXcQ', duracion_seg: 125, tipo_enlace: 'video' });
      expect(await browser.evaluate(`[...document.querySelectorAll('#tree .builder-module')].at(-1).textContent.includes('1.')`)).toBe(true);

      // Banco de preguntas: agregar una y comprobar que no se puede publicar sin el mínimo.
      await browser.evaluate(`[...document.querySelectorAll('#tree .builder-module')].at(-1).querySelector('.builder-node--exam').click()`);
      await browser.waitFor(`document.querySelector('#panel .builder-stats') !== null`, 'examen del módulo');
      await browser.click('#panel .builder-section-head .builder-button');
      await browser.fill('#panel .builder-question-editor textarea', '¿Qué muestra el video?');
      for (const [index, text] of ['Correcta', 'Opción dos', 'Opción tres', 'Opción cuatro'].entries()) {
        await browser.fill(`#panel .builder-option:nth-child(${index + 1}) input:not([type=radio])`, text);
      }
      await browser.evaluate(`document.querySelector('#panel .builder-question-editor select').selectedIndex = 1`);
      await browser.click('#panel .builder-question-editor button[type=submit]');
      await browser.waitFor(`document.querySelectorAll('#panel .builder-question').length === 1`, 'pregunta guardada');
      expect(await browser.evaluate(`document.querySelector('#panel .builder-question .builder-tag').textContent`)).toContain('Video desde navegador');
      await browser.click('#panel .builder-check input');
      await browser.click('#panel .builder-form button[type=submit]');
      await browser.waitFor(panelIdle);
      const evaluations = await api(`/admin/cursos/${course}/evaluaciones`);
      expect(evaluations.modulos.find(m => m.id_modulo === created.id_modulo).examen).toMatchObject({ banco: 1, publicado: false });

      await browser.viewport(390, 844);
      expect(await browser.evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true);

      // Aula del alumno: solo el módulo publicado, con su material numerado.
      await browser.navigate(`${origin}/aula.html?inscripcion=${enrollment}`);
      await browser.waitFor(`document.querySelectorAll('#syllabus .ruta-module').length === 1`, 'temario del alumno');
      expect(await browser.evaluate(`document.querySelectorAll('#syllabus img').length`)).toBe(0);
      expect(await browser.evaluate(`document.querySelector('#syllabus').textContent.includes('Módulo desde navegador')`)).toBe(false);
      expect(await browser.evaluate(`document.querySelector('#syllabus').textContent.includes('1.1.')`)).toBe(true);
      expect(await browser.evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true);

      await browser.evaluate(`localStorage.setItem('yesems_usuario', JSON.stringify({ nombre:'Aula', apellido:'Prueba', email:'aula-user@example.test', rol:'alumno' }))`);
      await browser.navigate(`${origin}/panel.html`);
      await browser.waitFor(`document.querySelectorAll('#mi-aula .panel-aula-step').length === 1`, 'resumen en Mi panel');
      expect(await browser.evaluate(`document.querySelector('#mi-aula .panel-aula-progress-count').textContent.includes('0 de 1')`)).toBe(true);
      expect(await browser.evaluate(`document.querySelector('#mi-aula .panel-aula-open').getAttribute('href')`)).toBe(`./aula.html?inscripcion=${enrollment}`);
      expect(await browser.evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true);

      await browser.evaluate(`localStorage.setItem('yesems_token','invalid')`);
      await browser.navigate(`${origin}/aula.html?inscripcion=${enrollment}&sesion=1`);
      await browser.waitFor(`!document.querySelector('#login').hidden`, 'aviso de sesión');
      expect(await browser.evaluate(`document.querySelectorAll('#syllabus .ruta-module').length`)).toBe(0);
      expect(browser.errors).toEqual([]);
    } finally { await browser.close(); }
  }, 90000);
  test('subir, descargar y reemplazar texto conserva permisos y extensión', async () => {
    state = await api(`/admin/cursos/${course}`);
    const mod = state.modulos.find(m => m.publicado && !m.archivado_at);
    const bytes = Buffer.from('Guía del curso para practicar');
    state = await upload(`/admin/cursos/${course}/modulos/${mod.id_modulo}/documentos`, { revision: state.curso.aula_revision, titulo: 'Guía TXT' }, { bytes, name: 'guia.txt', type: 'text/plain' });
    const doc = state.modulos.find(m => m.id_modulo === mod.id_modulo).documentos.find(d => d.titulo === 'Guía TXT');
    expect(doc.extension).toBe('txt');
    const url = `${origin}/api/aula/mia/${enrollment}/documentos/${doc.id_documento}`;
    const response = await fetch(url, { headers: { Authorization: `Bearer ${alumno}` } });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toContain('.txt');
    expect(await response.text()).toBe(bytes.toString());
    expect((await fetch(url, { headers: { Authorization: `Bearer ${other}` } })).status).toBe(404);
    state = await upload(`/admin/cursos/${course}/documentos/${doc.id_documento}`, { revision: state.curso.aula_revision, titulo: 'Datos CSV' }, { bytes: Buffer.from('tema,actividad\nuno,lectura'), name: 'datos.csv', type: 'text/csv' }, admin, 200, 'PUT');
    expect(state.modulos.find(m => m.id_modulo === mod.id_modulo).documentos.find(d => d.titulo === 'Datos CSV').extension).toBe('csv');
    expect((await fetch(url, { headers: { Authorization: `Bearer ${alumno}` } })).status).toBe(404);
  });
  test('organiza PDF y apoyos sin perder permisos ni relaciones al reemplazar', async () => {
    state = await api(`/admin/cursos/${course}`);
    const mod = state.modulos.find(m => m.publicado && !m.archivado_at);
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
    state = await upload(`/admin/cursos/${course}/modulos/${mod.id_modulo}/documentos`,
      { revision: state.curso.aula_revision, titulo: 'Tema central', tipo_material: 'pdf', principal_id: '' }, { bytes: pdf });
    const principal = state.modulos.find(m => m.id_modulo === mod.id_modulo).documentos.find(d => d.titulo === 'Tema central');
    state = await upload(`/admin/cursos/${course}/modulos/${mod.id_modulo}/documentos`,
      { revision: state.curso.aula_revision, titulo: 'Mapa del tema', tipo_material: 'organizador', principal_id: principal.id_documento },
      { bytes: Buffer.from('Mapa conceptual'), name: 'mapa.txt', type: 'text/plain' });
    let support = state.modulos.find(m => m.id_modulo === mod.id_modulo).documentos.find(d => d.titulo === 'Mapa del tema');
    expect(support).toMatchObject({ tipo_material: 'organizador', principal_id: principal.id_documento });
    state = await api(`/admin/cursos/${course}/modulos/${mod.id_modulo}/videos`, 'POST',
      { revision: state.curso.aula_revision, titulo: 'Demostracion', url: 'https://youtu.be/dQw4w9WgXcQ', duracion_seg: 90, principal_id: principal.id_documento }, admin, 201);
    const videoId = state.modulos.find(m => m.id_modulo === mod.id_modulo).videos.find(v => v.titulo === 'Demostracion').id_video;
    await api(`/admin/cursos/${course}/documentos/${support.id_documento}/organizacion`, 'PATCH',
      { revision: state.curso.aula_revision, titulo: support.titulo, tipo_material: 'organizador', principal_id: 2147483647 }, admin, 400);
    state = await upload(`/admin/cursos/${course}/documentos/${principal.id_documento}`,
      { revision: state.curso.aula_revision, titulo: 'Tema central actualizado', tipo_material: 'pdf', principal_id: '' },
      { bytes: pdf }, admin, 200, 'PUT');
    const updated = state.modulos.find(m => m.id_modulo === mod.id_modulo).documentos.find(d => d.titulo === 'Tema central actualizado');
    support = state.modulos.find(m => m.id_modulo === mod.id_modulo).documentos.find(d => d.id_documento === support.id_documento);
    expect(support.principal_id).toBe(updated.id_documento);
    expect(state.modulos.find(m => m.id_modulo === mod.id_modulo).videos.find(v => v.id_video === videoId).principal_id).toBe(updated.id_documento);
    const own = await api(`/mia/${enrollment}`, 'GET', null, alumno);
    const ownContent = own.modulos.find(m => m.id_modulo === mod.id_modulo).contenido;
    expect(ownContent.find(c => c.id === support.id_documento && c.tipo === 'infografia')).toBeDefined();
    expect(ownContent.find(c => c.id === videoId && c.tipo === 'video')).toMatchObject({ tipo: 'video', youtube_id: 'dQw4w9WgXcQ', obligatorio: true, visto: false, porcentaje: 0 });
    expect(JSON.stringify(own)).not.toContain('archivo_url');
    await api(`/admin/cursos/${course}/modulos/${mod.id_modulo}/orden-documentos`, 'PUT',
      { revision: state.curso.aula_revision, documentos: [updated.id_documento] }, admin, 400);
    const ids = state.modulos.find(m => m.id_modulo === mod.id_modulo).documentos.map(d => d.id_documento).reverse();
    state = await api(`/admin/cursos/${course}/modulos/${mod.id_modulo}/orden-documentos`, 'PUT',
      { revision: state.curso.aula_revision, documentos: ids });
    expect(state.modulos.find(m => m.id_modulo === mod.id_modulo).documentos.map(d => d.id_documento)).toEqual(ids);
    expect((await fetch(`${origin}/api/aula/mia/${enrollment}/documentos/${support.id_documento}`, { headers: { Authorization: `Bearer ${other}` } })).status).toBe(404);
  }, 90000);
  test('elimina solo un módulo archivado con título confirmado y retira sus datos asociados', async () => {
    state = await api(`/admin/cursos/${course}`);
    state = await api(`/admin/cursos/${course}/modulos`, 'POST', { revision: state.curso.aula_revision, titulo: 'Módulo desechable' }, admin, 201);
    const moduleId = state.modulos.find(mod => mod.titulo === 'Módulo desechable').id_modulo;
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
    state = await upload(`/admin/cursos/${course}/modulos/${moduleId}/documentos`, { revision: state.curso.aula_revision, titulo: 'Archivo de prueba' }, { bytes: pdf });
    const originalId = state.modulos.find(mod => mod.id_modulo === moduleId).documentos[0].id_documento;
    state = await upload(`/admin/cursos/${course}/documentos/${originalId}`, { revision: state.curso.aula_revision, titulo: 'Archivo actualizado' }, { bytes: pdf }, admin, 200, 'PUT');
    state = await api(`/admin/cursos/${course}/modulos/${moduleId}/videos`, 'POST', { revision: state.curso.aula_revision, titulo: 'Video de prueba', url: 'https://youtu.be/dQw4w9WgXcQ', duracion_seg: 30 }, admin, 201);
    await pool.query('INSERT INTO aula_modulo_progreso(id_inscripcion,id_modulo,completado_at) VALUES ($1,$2,now())', [enrollment, moduleId]);
    const endpoint = `/admin/cursos/${course}/modulos/${moduleId}`;
    await api(endpoint, 'DELETE', { revision: state.curso.aula_revision, titulo_confirmado: 'Módulo desechable' }, alumno, 403);
    await api(endpoint, 'DELETE', { revision: state.curso.aula_revision, titulo_confirmado: 'Módulo desechable' }, admin, 409);
    state = await api(`${endpoint}/archivo`, 'PATCH', { revision: state.curso.aula_revision, archivado: true });
    await api(endpoint, 'DELETE', { revision: state.curso.aula_revision, titulo_confirmado: 'Otro título' }, admin, 400);
    const currentRevision = state.curso.aula_revision;
    await api(endpoint, 'DELETE', { revision: currentRevision - 1, titulo_confirmado: 'Módulo desechable' }, admin, 409);
    state = await api(endpoint, 'DELETE', { revision: currentRevision, titulo_confirmado: 'Módulo desechable' });
    expect(state.modulos.some(mod => mod.id_modulo === moduleId)).toBe(false);
    for (const table of ['aula_modulos', 'aula_documentos', 'aula_videos', 'aula_modulo_progreso']) {
      const result = await pool.query(`SELECT count(*)::int AS total FROM ${table} WHERE id_modulo=$1`, [moduleId]);
      expect(result.rows[0].total).toBe(0);
    }
    expect(state.modulos.map(mod => mod.orden)).toEqual(state.modulos.map((_, index) => index + 1));
  });
  test('ruta por módulos: videos obligatorios, banco aleatorio, bloqueo durante el examen, recomendaciones, final y constancia', async () => {
    // Curso limpio para recorrer la ruta completa.
    const cat = (await pool.query("SELECT id_categoria FROM categorias WHERE nombre='Aula prueba'")).rows[0].id_categoria;
    const curso = (await pool.query("INSERT INTO cursos(id_categoria,nombre,duracion_horas,precio,cupo) VALUES ($1,'Ruta por módulos',20,500,10) RETURNING id_curso", [cat])).rows[0].id_curso;
    const insc = (await pool.query("INSERT INTO inscripciones(id_usuario,id_curso,monto_total,estado) VALUES ($1,$2,500,'confirmada') RETURNING id_inscripcion", [userId, curso])).rows[0].id_inscripcion;
    await pool.query("INSERT INTO pagos(id_inscripcion,monto,metodo_pago,estado) VALUES ($1,500,'efectivo','completado')", [insc]);
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
    let st = await api(`/admin/cursos/${curso}/modulos`, 'POST', { revision: 0, titulo: 'Fundamentos' }, admin, 201);
    st = await api(`/admin/cursos/${curso}/modulos`, 'POST', { revision: st.curso.aula_revision, titulo: 'Direccionamiento' }, admin, 201);
    const [modA, modB] = st.modulos.map(m => m.id_modulo);
    st = await api(`/admin/cursos/${curso}/modulos/${modA}/videos`, 'POST', { revision: st.curso.aula_revision, titulo: '¿Qué es una red?', url: 'https://youtu.be/dQw4w9WgXcQ', duracion_seg: 60 }, admin, 201);
    st = await upload(`/admin/cursos/${curso}/modulos/${modA}/documentos`, { revision: st.curso.aula_revision, titulo: 'Tipos de cable', tipo_material: 'organizador' }, { bytes: pdf });
    st = await api(`/admin/cursos/${curso}/modulos/${modA}/videos`, 'POST', { revision: st.curso.aula_revision, titulo: 'Modelo OSI', tipo_enlace: 'presentacion', url: 'https://docs.google.com/presentation/d/1AbCdEfGhIjKlMnOpQrStUv/edit' }, admin, 201);
    st = await api(`/admin/cursos/${curso}/modulos/${modB}/videos`, 'POST', { revision: st.curso.aula_revision, titulo: 'Direcciones IPv4', url: 'https://www.youtube.com/watch?v=9bZkp7q19f0', duracion_seg: 40 }, admin, 201);
    st = await upload(`/admin/cursos/${curso}/modulos/${modB}/documentos`, { revision: st.curso.aula_revision, titulo: 'Clases de red' }, { bytes: pdf });
    const a = st.modulos.find(m => m.id_modulo === modA), b = st.modulos.find(m => m.id_modulo === modB);
    const videoA = a.videos.find(v => v.tipo_enlace === 'video').id_video, docA = a.documentos[0].id_documento;
    const slidesA = a.videos.find(v => v.tipo_enlace === 'presentacion').id_video;
    const videoB = b.videos[0].id_video, docB = b.documentos[0].id_documento;
    // Orden unificado 1.1, 1.2, 1.3: presentación, video, infografía.
    await api(`/admin/cursos/${curso}/modulos/${modA}/orden-contenido`, 'PUT', { revision: st.curso.aula_revision, contenido: [{ tipo: 'video', id: videoA }] }, admin, 400);
    st = await api(`/admin/cursos/${curso}/modulos/${modA}/orden-contenido`, 'PUT', { revision: st.curso.aula_revision,
      contenido: [{ tipo: 'video', id: slidesA }, { tipo: 'video', id: videoA }, { tipo: 'documento', id: docA }] });
    for (const id of [modA, modB]) st = await api(`/admin/cursos/${curso}/modulos/${id}/publicacion`, 'PATCH', { revision: st.curso.aula_revision, publicado: true });

    // Banco: el examen no se publica con menos del triple de preguntas por intento.
    let ev = await api(`/admin/cursos/${curso}/evaluaciones`);
    expect(ev.modulos[0].examen).toMatchObject({ id_examen: null, preguntas_por_intento: 10, minimo_aprobacion: 80, banco: 0, banco_minimo: 30 });
    expect(ev.examen_final).toMatchObject({ id_examen: null, preguntas_por_intento: 20 });
    await api(`/admin/cursos/${curso}/evaluaciones`, 'GET', null, alumno, 403);
    const config = { titulo: 'Examen del módulo', introduccion: 'Las preguntas salen de los videos que viste.', preguntas_por_intento: 10, minimo_aprobacion: 80, publicado: true };
    await api(`/admin/cursos/${curso}/modulos/${modA}/examen`, 'PUT', config, admin, 409);
    const lote = (prefix, fuente) => Array.from({ length: 30 }, (_, i) => ({
      pregunta: `${prefix} pregunta ${i + 1}`, opciones: [`Correcta ${prefix}${i}`, `Incorrecta ${prefix}${i} a`, `Incorrecta ${prefix}${i} b`], indice_correcto: 0,
      fuente: fuente(i),
    }));
    await api(`/admin/cursos/${curso}/modulos/${modA}/preguntas`, 'POST', { pregunta: 'Ajena', opciones: ['a', 'b'], indice_correcto: 0, fuente: { tipo: 'video', id: videoB } }, admin, 400);
    await api(`/admin/cursos/${curso}/modulos/${modA}/preguntas`, 'POST', { pregunta: 'Alumno', opciones: ['a', 'b'], indice_correcto: 0 }, alumno, 403);
    const bancoA = await api(`/admin/cursos/${curso}/modulos/${modA}/preguntas`, 'POST',
      { preguntas: lote('A', i => i < 15 ? { tipo: 'video', id: videoA } : { tipo: 'documento', id: docA }) }, admin, 201);
    expect(bancoA.preguntas).toHaveLength(30);
    expect(bancoA.preguntas[0].fuente).toMatchObject({ tipo: 'video', id: videoA, titulo: '¿Qué es una red?' });
    await api(`/admin/cursos/${curso}/modulos/${modB}/preguntas`, 'POST', { preguntas: lote('B', () => ({ tipo: 'video', id: videoB })) }, admin, 201);
    await api(`/admin/cursos/${curso}/examen-final`, 'PUT', { ...config, titulo: 'Final', preguntas_por_intento: 20 }, admin, 409);
    await api(`/admin/cursos/${curso}/modulos/${modA}/examen`, 'PUT', config);
    await api(`/admin/cursos/${curso}/modulos/${modB}/examen`, 'PUT', config);
    ev = await api(`/admin/cursos/${curso}/examen-final`, 'PUT', { ...config, titulo: 'Examen final', introduccion: 'Reúne todo el curso.', preguntas_por_intento: 20 });
    expect(ev).toMatchObject({ banco_total: 60, examen_final: { publicado: true, preguntas_por_intento: 20 } });
    expect(ev.modulos[0].cobertura).toEqual(expect.arrayContaining([{ id_video: videoA, id_documento: null, n: 15 }, { id_video: null, id_documento: docA, n: 15 }]));
    // Retirar preguntas no puede dejar un banco publicado por debajo del mínimo.
    await api(`/admin/cursos/${curso}/modulos/${modA}/preguntas/${bancoA.preguntas[0].id_pregunta}`, 'DELETE', null, admin, 409);

    // Ruta del alumno: módulo 1 abierto, módulo 2 bloqueado sin enlaces ni archivos.
    let ruta = await api(`/mia/${insc}`, 'GET', null, alumno);
    expect(ruta.modulos.map(m => m.estado)).toEqual(['en_curso', 'bloqueado']);
    expect(ruta.modulos[0].contenido.map(c => [c.numero, c.tipo])).toEqual([['1.1.', 'presentacion_enlace'], ['1.2.', 'video'], ['1.3.', 'infografia']]);
    expect(ruta.modulos[0].contenido[0].url).toBe('https://docs.google.com/presentation/d/1AbCdEfGhIjKlMnOpQrStUv/embed');
    expect(ruta.modulos[0].examen).toMatchObject({ numero: '1.4.', disponible: true, desbloqueado: false, pendientes: 1, introduccion: config.introduccion });
    expect(ruta.modulos[1].contenido.every(c => c.url === null && c.youtube_id === null && c.disponible === false)).toBe(true);
    expect(ruta.examen_final).toMatchObject({ numero: 'F', desbloqueado: false });
    expect(JSON.stringify(ruta)).not.toMatch(/indice_correcto|"correcta"|archivo_url/);
    expect((await fetch(`${origin}/api/aula/mia/${insc}/documentos/${docB}`, { headers: { Authorization: `Bearer ${alumno}` } })).status).toBe(403);
    expect((await fetch(`${origin}/api/aula/mia/${insc}/documentos/${docA}`, { headers: { Authorization: `Bearer ${alumno}` } })).status).toBe(200);
    await api(`/mia/${insc}/videos/${videoB}/avance`, 'POST', { segundos: 30 }, alumno, 403);
    await api(`/mia/${insc}/videos/${slidesA}/avance`, 'POST', { segundos: 30 }, alumno, 400);
    await api(`/mia/${insc}/videos/${videoA}/avance`, 'POST', { segundos: 30 }, other, 404);

    // Sin ver el video el examen no abre.
    let exam = await api(`/mia/${insc}/examenes/${ruta.modulos[0].examen.id_examen}`, 'GET', null, alumno);
    expect(exam.examen.motivo_bloqueo).toMatch(/video pendiente/);
    await api(`/mia/${insc}/examenes/${ruta.modulos[0].examen.id_examen}/intentos`, 'POST', null, alumno, 409);

    // Adelantar o enviar latidos seguidos no completa el video: el crédito sigue al reloj del servidor.
    let avance = (await api(`/mia/${insc}/videos/${videoA}/avance`, 'POST', { segundos: 60 }, alumno)).avance;
    expect(avance).toMatchObject({ segundos_vistos: 15, visto: false });
    avance = (await api(`/mia/${insc}/videos/${videoA}/avance`, 'POST', { segundos: 60 }, alumno)).avance;
    expect(avance.segundos_vistos).toBeLessThan(25);
    await pool.query("UPDATE aula_video_progreso SET ultimo_latido_at=now()-interval '60 seconds' WHERE id_inscripcion=$1", [insc]);
    avance = (await api(`/mia/${insc}/videos/${videoA}/avance`, 'POST', { segundos: 60 }, alumno)).avance;
    expect(avance).toMatchObject({ segundos_vistos: 60, porcentaje: 100, visto: true });

    // Intento 1: el material se bloquea mientras está abierto y el intento se reanuda igual.
    const examA = ruta.modulos[0].examen.id_examen, examB = ruta.modulos[1].examen.id_examen;
    const t1 = (await api(`/mia/${insc}/examenes/${examA}/intentos`, 'POST', null, alumno, 201)).intento;
    expect(t1).toMatchObject({ numero: 1, minimo_aprobacion: 80 });
    expect(t1.preguntas).toHaveLength(10);
    expect(JSON.stringify(t1)).not.toMatch(/"correcta"|indice_correcto|fuente|id_pregunta/);
    expect((await api(`/mia/${insc}/examenes/${examA}/intentos`, 'POST', null, alumno, 201)).intento.id_intento).toBe(t1.id_intento);
    expect((await api(`/mia/${insc}/intento-abierto`, 'GET', null, alumno)).intento.id_intento).toBe(t1.id_intento);
    ruta = await api(`/mia/${insc}`, 'GET', null, alumno);
    expect(ruta.examen_en_curso).toEqual({ id_intento: t1.id_intento, id_examen: examA });
    expect(ruta.modulos[0].contenido.every(c => !c.disponible && c.url === null && c.youtube_id === null)).toBe(true);
    expect((await fetch(`${origin}/api/aula/mia/${insc}/documentos/${docA}`, { headers: { Authorization: `Bearer ${alumno}` } })).status).toBe(423);
    await api(`/mia/${insc}/videos/${videoA}/avance`, 'POST', { segundos: 10 }, alumno, 423);
    await api(`/mia/${insc}/examenes/${examB}/intentos`, 'POST', null, alumno, 409);
    await api(`/mia/${insc}/intentos/${t1.id_intento}/envio`, 'POST', { respuestas: [0] }, alumno, 400);
    await api(`/mia/${insc}/intentos/${t1.id_intento}/envio`, 'POST', { respuestas: Array(10).fill(0) }, other, 404);

    // Reprobar con 70 %: recomienda repasar lo que falló, con su numeración.
    const correctas = t => t.preguntas.map(q => q.opciones.findIndex(o => o.startsWith('Correcta')));
    const respuestas1 = correctas(t1).map((r, i) => i < 7 ? r : (r + 1) % 3);
    const reprobado = await api(`/mia/${insc}/intentos/${t1.id_intento}/envio`, 'POST', { respuestas: respuestas1 }, alumno);
    expect(reprobado.intento).toMatchObject({ numero: 1, correctas: 7, total: 10, calificacion: 70, aprobado: false, es_final: false });
    expect(reprobado.recomendaciones.length).toBeGreaterThan(0);
    expect(reprobado.recomendaciones.reduce((n, r) => n + r.fallos, 0)).toBe(3);
    for (const r of reprobado.recomendaciones) expect(['1.2.', '1.3.']).toContain(r.numero);
    await api(`/mia/${insc}/intentos/${t1.id_intento}/envio`, 'POST', { respuestas: respuestas1 }, alumno, 409);
    exam = await api(`/mia/${insc}/examenes/${examA}`, 'GET', null, alumno);
    expect(exam.historial).toEqual([expect.objectContaining({ numero: 1, calificacion: 70, aprobado: false })]);
    expect(exam.recomendaciones).toEqual(reprobado.recomendaciones);
    expect(exam.examen).toMatchObject({ desbloqueado: true, intentos: 1, motivo_bloqueo: null });

    // Intento 2: preguntas distintas a las del intento 1 (el banco tiene 30).
    const t2 = (await api(`/mia/${insc}/examenes/${examA}/intentos`, 'POST', null, alumno, 201)).intento;
    expect(t2.numero).toBe(2);
    const textos1 = new Set(t1.preguntas.map(q => q.pregunta));
    expect(t2.preguntas.filter(q => textos1.has(q.pregunta))).toHaveLength(0);
    // Editar el banco no altera las preguntas que ya se entregaron.
    const snapshot = (await pool.query('SELECT preguntas FROM aula_examen_intentos WHERE id_intento=$1', [t2.id_intento])).rows[0].preguntas;
    await api(`/admin/cursos/${curso}/modulos/${modA}/preguntas/${snapshot[0].id_pregunta}`, 'PUT', { pregunta: 'Texto editado', opciones: ['Incorrecta editada', 'Correcta editada'], indice_correcto: 1 });
    expect((await pool.query('SELECT preguntas FROM aula_examen_intentos WHERE id_intento=$1', [t2.id_intento])).rows[0].preguntas).toEqual(snapshot);
    const aprobado = await api(`/mia/${insc}/intentos/${t2.id_intento}/envio`, 'POST', { respuestas: correctas(t2) }, alumno);
    expect(aprobado).toMatchObject({ intento: { calificacion: 100, aprobado: true }, recomendaciones: [], constancia: null });
    expect((await pool.query('SELECT completado_at FROM aula_modulo_progreso WHERE id_inscripcion=$1 AND id_modulo=$2', [insc, modA])).rows[0].completado_at).toBeTruthy();
    await api(`/mia/${insc}/examenes/${examA}/intentos`, 'POST', null, alumno, 409);

    // Módulo 2 desbloqueado; el final sigue cerrado hasta aprobarlo.
    ruta = await api(`/mia/${insc}`, 'GET', null, alumno);
    expect(ruta.modulos.map(m => m.estado)).toEqual(['aprobado', 'en_curso']);
    expect(ruta.progreso).toEqual({ completados: 1, total: 2, porcentaje: 50 });
    expect(ruta.modulos[1].contenido[0]).toMatchObject({ numero: '2.1.', youtube_id: '9bZkp7q19f0', disponible: true });
    await api(`/mia/${insc}/examenes/${ruta.examen_final.id_examen}/intentos`, 'POST', null, alumno, 409);
    await api(`/mia/${insc}/videos/${videoB}/avance`, 'POST', { segundos: 10 }, alumno);
    await pool.query("UPDATE aula_video_progreso SET ultimo_latido_at=now()-interval '60 seconds' WHERE id_inscripcion=$1 AND id_video=$2", [insc, videoB]);
    await api(`/mia/${insc}/videos/${videoB}/avance`, 'POST', { segundos: 60 }, alumno);
    const tB = (await api(`/mia/${insc}/examenes/${examB}/intentos`, 'POST', null, alumno, 201)).intento;
    await api(`/mia/${insc}/intentos/${tB.id_intento}/envio`, 'POST', { respuestas: correctas(tB) }, alumno);

    // Examen final: 20 preguntas repartidas entre ambos bancos; al aprobar se emite la constancia.
    ruta = await api(`/mia/${insc}`, 'GET', null, alumno);
    expect(ruta.examen_final).toMatchObject({ desbloqueado: true, introduccion: 'Reúne todo el curso.' });
    const tf = (await api(`/mia/${insc}/examenes/${ruta.examen_final.id_examen}/intentos`, 'POST', null, alumno, 201)).intento;
    expect(tf.preguntas).toHaveLength(20);
    const porModulo = (await pool.query(`SELECT q->>'id_modulo' AS m, count(*)::int AS n FROM aula_examen_intentos t, jsonb_array_elements(t.preguntas) q
      WHERE t.id_intento=$1 GROUP BY 1`, [tf.id_intento])).rows;
    expect(porModulo.map(r => r.n)).toEqual([10, 10]);
    const final = await api(`/mia/${insc}/intentos/${tf.id_intento}/envio`, 'POST', { respuestas: correctas(tf) }, alumno);
    expect(final.intento).toMatchObject({ aprobado: true, es_final: true });
    expect(final.constancia.folio).toBeTruthy();
    expect((await pool.query('SELECT estado FROM inscripciones WHERE id_inscripcion=$1', [insc])).rows[0].estado).toBe('completada');
    ruta = await api(`/mia/${insc}`, 'GET', null, alumno);
    expect(ruta.constancia.folio).toBe(final.constancia.folio);
    expect(ruta.progreso.porcentaje).toBe(100);
    await api(`/mia/${insc}/examenes/${ruta.examen_final.id_examen}/intentos`, 'POST', null, alumno, 409);
    // Un módulo con exámenes presentados no se puede borrar definitivamente.
    st = await api(`/admin/cursos/${curso}`);
    st = await api(`/admin/cursos/${curso}/modulos/${modA}/archivo`, 'PATCH', { revision: st.curso.aula_revision, archivado: true });
    await api(`/admin/cursos/${curso}/modulos/${modA}`, 'DELETE', { revision: st.curso.aula_revision, titulo_confirmado: 'Fundamentos' }, admin, 409);
  }, 90000);
});
