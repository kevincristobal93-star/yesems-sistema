// Navegador y multipart reales, API local simulada. No usa cuentas, base ni almacenamiento de producción.
const express = require('express');
const multer = require('multer');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { startBrowser } = require('./helpers/browser-client');
const suite = process.env.YES_EMS_AULA_UPLOAD_BROWSER_TEST === '1' ? describe : describe.skip;

suite('Carga de PDF del constructor de cursos en navegador', () => {
  let server, browser, origin, artifacts, failure = false, requests = [], release;
  const state = { curso: { id_curso: 1, nombre: 'Curso de prueba', activo: true, aula_revision: 0, imagenes_publicas: [] }, modulos: [
    { id_modulo: 1, titulo: 'Material general', descripcion: '', orden: 1, publicado: false, archivado_at: null, documentos: [], videos: [] },
  ] };
  const evaluaciones = () => ({
    modulos: [{ id_modulo: 1, titulo: 'Material general', publicado: false, cobertura: [],
      examen: { id_examen: null, titulo: 'Examen del módulo', introduccion: '', preguntas_por_intento: 10, minimo_aprobacion: 80, publicado: false, banco: 0, intentos: 0, banco_minimo: 30 } }],
    examen_final: { id_examen: null, titulo: 'Examen final del curso', introduccion: '', preguntas_por_intento: 20, minimo_aprobacion: 80, publicado: false, banco: 0, intentos: 0, banco_minimo: null },
    banco_total: 0,
  });
  const form = '#panel .builder-form';
  const pdf = '%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n';
  async function selectFile(filename = 'manual_prueba.pdf', size = null) {
    await browser.evaluate(`(() => {
      const input = document.querySelector('${form} input[type=file]');
      const data = new DataTransfer();
      data.items.add(new File([${size ? `new Uint8Array(${size})` : JSON.stringify(pdf)}], ${JSON.stringify(filename)}, {type:'application/pdf'}));
      input.files = data.files; input.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
  }
  const status = () => browser.evaluate(`document.querySelector('${form} .builder-status').textContent`);
  async function waitRelease() {
    for (let i = 0; !release && i < 100; i++) await new Promise(r => setTimeout(r, 20));
    expect(release).toEqual(expect.any(Function)); release(); release = null;
  }
  beforeAll(async () => {
    const app = express();
    // Mismos límites que el servidor real (aula.routes.js).
    const parser = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 5, parts: 6, fieldSize: 2000 } }).single('archivo');
    app.get('/api/aula/admin/cursos', (_req, res) => res.json({ ok: true, cursos: [state.curso] }));
    app.get('/api/aula/admin/cursos/1', (_req, res) => res.json({ ok: true, ...state }));
    app.get('/api/aula/admin/cursos/1/evaluaciones', (_req, res) => res.json({ ok: true, ...evaluaciones() }));
    app.use('/api/aula', (req, res) => parser(req, res, error => {
      if (error) return res.status(400).json({ mensaje: error.code });
      requests.push({ method: req.method, path: req.path, fields: req.body, file: req.file?.buffer.toString() });
      if (failure) return res.status(503).json({ mensaje: 'Almacenamiento no disponible. Intenta nuevamente.' });
      release = () => {
        state.modulos[0].documentos = [{ id_documento: 1, titulo: req.body.titulo, descripcion: req.body.descripcion, bytes: req.file.buffer.length,
          extension: 'pdf', tipo_material: req.body.tipo_material, principal_id: null, orden: 1, posicion: 1 }];
        state.curso.aula_revision++;
        res.status(req.method === 'POST' ? 201 : 200).json({ ok: true, ...state });
      };
    }));
    // La API se sirve en loopback para conservar los bytes multipart enviados por el navegador.
    app.get('/aula-builder.js', async (_req, res) => {
      const source = await fs.readFile(path.resolve(__dirname, '../../frontend/aula-builder.js'), 'utf8');
      res.type('application/javascript').send(source.replace('https://yesems-sistema-1.onrender.com/api/aula', '/api/aula'));
    });
    app.use(express.static(path.resolve(__dirname, '../../frontend')));
    server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    origin = `http://127.0.0.1:${server.address().port}`;
    artifacts = await fs.mkdtemp(path.join(os.tmpdir(), 'yesems-upload-preview-'));
    browser = await startBrowser(origin);
    await browser.navigate(origin + '/admin-aula.html');
    await browser.evaluate("localStorage.setItem('yesems_admin_token','solo-prueba-local')");
    await browser.navigate(origin + '/admin-aula.html?curso=1');
    await browser.waitFor("document.querySelectorAll('#tree .builder-module').length===1");
    await browser.click('#tree .builder-module .builder-add');
    await browser.click('#panel .builder-card:nth-child(4)');
    await browser.waitFor(`document.querySelector('${form} input[type=file]')`);
  }, 60000);
  afterAll(async () => {
    try { if (browser) await browser.close(); }
    finally { if (server) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }); }
    if (artifacts) console.log('Capturas locales: ' + artifacts);
  }, 30000);

  test('sin archivo no envía nada y el campo queda marcado como requerido', async () => {
    await browser.click(`${form} button[type=submit]`);
    expect(await browser.evaluate(`document.querySelector('${form} input[type=file]').matches(':invalid')`)).toBe(true);
    expect(requests).toHaveLength(0);
  });

  test('rechaza archivos incorrectos y grandes antes de enviarlos', async () => {
    await selectFile('programa.exe');
    await browser.click(`${form} button[type=submit]`);
    expect(await status()).toContain('Revisa el archivo');
    await selectFile('grande.pdf', 5 * 1024 * 1024 + 1);
    await browser.click(`${form} button[type=submit]`);
    expect(await status()).toContain('máximo 5 MB');
    expect(requests).toHaveLength(0);
  });

  test('completa el título, muestra el error junto al botón y conserva el PDF para reintentar', async () => {
    failure = true;
    await browser.fill(`${form} input:not([type=file])`, '');
    await selectFile();
    expect(await browser.evaluate(`document.querySelector('${form} input:not([type=file])').value`)).toBe('manual prueba');
    await browser.click(`${form} button[type=submit]`);
    await browser.waitFor(`document.querySelector('${form} .builder-status').classList.contains('is-error') && document.querySelector('${form} .builder-status').textContent.includes('Almacenamiento')`);
    expect(await browser.evaluate(`document.querySelector('${form} input[type=file]').files.length`)).toBe(1);
    expect(await browser.evaluate(`document.querySelector('${form} button[type=submit]').disabled`)).toBe(false);
    expect(requests[0].file).toBe(pdf);
    await browser.viewport(390, 844);
    await browser.screenshot(path.join(artifacts, 'error-pdf-mobile.png'));
    failure = false;
  });

  test('la carga multipart bloquea el formulario y abre el material guardado', async () => {
    await browser.click(`${form} button[type=submit]`);
    await browser.waitFor(`document.querySelector('${form} .builder-status').textContent==='Subiendo archivo…'`);
    expect(await browser.evaluate(`document.querySelector('${form} button[type=submit]').disabled`)).toBe(true);
    await waitRelease();
    await browser.waitFor("document.querySelector('#panel h2').textContent==='1.1. manual prueba'");
    expect(requests[1]).toMatchObject({ method: 'POST', path: '/admin/cursos/1/modulos/1/documentos', file: pdf,
      fields: { titulo: 'manual prueba', revision: '0', tipo_material: 'pdf' } });
    expect(await browser.evaluate("document.querySelector('#tree').textContent.includes('1.1. manual prueba')")).toBe(true);
    expect(await browser.evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true);
    await browser.screenshot(path.join(artifacts, 'pdf-guardado-mobile.png'));
  });

  test('reemplazar envía PUT con la revisión actual', async () => {
    await selectFile('version_nueva.pdf');
    await browser.click(`${form} button[type=submit]`);
    await waitRelease();
    await browser.waitFor(`document.querySelector('#panel').getAttribute('aria-busy')==='false'`);
    expect(requests[2]).toMatchObject({ method: 'PUT', path: '/admin/cursos/1/documentos/1', fields: { revision: '1', tipo_material: 'pdf' } });
    expect(browser.errors).toEqual([]);
  });
});
