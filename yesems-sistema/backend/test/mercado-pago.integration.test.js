// Flujo completo de Mercado Pago contra PostgreSQL aislado. La API de Mercado Pago se simula:
// no se usan credenciales reales ni se mueve dinero.
const crypto = require('node:crypto');
const enabled = process.env.YES_EMS_ISOLATED_TEST === '1' && process.env.NODE_ENV === 'test'
  && process.env.TEST_DATABASE_URL && process.env.DATABASE_URL === process.env.TEST_DATABASE_URL;
const integration = enabled ? describe : describe.skip;

integration('Mercado Pago: checkout, webhook firmado y confirmación del pago (PostgreSQL aislado)', () => {
  const SECRET = 'secreto-webhook-de-prueba';
  const MP_KEYS = ['MERCADOPAGO_ACCESS_TOKEN', 'MERCADOPAGO_FRONTEND_URL', 'MERCADOPAGO_WEBHOOK_URL', 'MERCADOPAGO_WEBHOOK_SECRET'];
  const previousEnv = Object.fromEntries(MP_KEYS.map(key => [key, process.env[key]]));
  const realFetch = global.fetch;
  const mp = { preferences: [], payments: new Map(), failPreference: false, paymentQueries: 0 };
  let pool, server, origin, alumno, otro, userId, course, sign;

  function configure(token = 'TEST-0000-prueba') {
    Object.assign(process.env, {
      MERCADOPAGO_ACCESS_TOKEN: token,
      MERCADOPAGO_FRONTEND_URL: 'https://yesems-web.onrender.com',
      MERCADOPAGO_WEBHOOK_URL: 'https://yesems-sistema-1.onrender.com/api/pagos/mercado-pago/webhook',
      MERCADOPAGO_WEBHOOK_SECRET: SECRET,
    });
  }
  async function api(path, { method = 'GET', body, token, headers = {} } = {}) {
    const res = await fetch(`${origin}/api${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch { /* respuesta vacía */ }
    return { status: res.status, json };
  }
  async function enrollment(monto = 1500) {
    return (await pool.query("INSERT INTO inscripciones(id_usuario,id_curso,monto_total,estado) VALUES ($1,$2,$3,'pendiente') RETURNING id_inscripcion", [userId, course, monto])).rows[0].id_inscripcion;
  }
  // Firma como lo hace Mercado Pago: HMAC-SHA256 de "id:…;request-id:…;ts:…;" con la clave secreta.
  function signature(dataId, requestId, secret = SECRET) {
    const ts = String(Math.floor(Date.now() / 1000));
    const v1 = crypto.createHmac('sha256', secret).update(`id:${dataId};request-id:${requestId};ts:${ts};`).digest('hex');
    return `ts=${ts},v1=${v1}`;
  }
  async function webhook(dataId, { secret = SECRET, sign: signed = true } = {}) {
    const requestId = crypto.randomUUID();
    const res = await realFetch(`${origin}/api/pagos/mercado-pago/webhook?data.id=${dataId}&type=payment`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-request-id': requestId, ...(signed ? { 'x-signature': signature(dataId, requestId, secret) } : {}) },
      body: JSON.stringify({ type: 'payment', action: 'payment.updated', data: { id: String(dataId) } }),
    });
    await res.text();
    return res.status;
  }
  function mpPayment(id, preference, overrides = {}) {
    mp.payments.set(String(id), { id: Number(id), status: 'approved', currency_id: 'MXN', transaction_amount: preference.items[0].unit_price, external_reference: preference.external_reference, ...overrides });
  }
  const pagos = async id => (await pool.query('SELECT * FROM pagos WHERE id_inscripcion=$1 ORDER BY id_pago', [id])).rows;
  const estado = async id => (await pool.query('SELECT estado FROM inscripciones WHERE id_inscripcion=$1', [id])).rows[0].estado;

  beforeAll(async () => {
    const url = new URL(process.env.TEST_DATABASE_URL);
    if (url.hostname !== '127.0.0.1' || url.pathname !== '/yesems_progress_test') throw Error('Solo base temporal.');
    configure();
    // Solo se intercepta api.mercadopago.com; todo lo demás va a la red local de la prueba.
    global.fetch = async (input, init = {}) => {
      const target = new URL(typeof input === 'string' ? input : input.url);
      if (target.origin !== 'https://api.mercadopago.com') return realFetch(input, init);
      const auth = new Headers(init.headers).get('authorization');
      if (auth !== `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}`) return new Response('{}', { status: 401 });
      if (init.method === 'POST' && target.pathname === '/checkout/preferences') {
        if (mp.failPreference) return new Response('{"message":"internal"}', { status: 500 });
        const body = JSON.parse(init.body);
        const id = `pref-${mp.preferences.length + 1}`;
        mp.preferences.push(body);
        return Response.json({ id, init_point: `https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=${id}`, sandbox_init_point: `https://sandbox.mercadopago.com.mx/checkout/v1/redirect?pref_id=${id}` }, { status: 201 });
      }
      const match = target.pathname.match(/^\/v1\/payments\/(\d+)$/);
      if (match) {
        mp.paymentQueries++;
        const payment = mp.payments.get(match[1]);
        return payment ? Response.json(payment) : new Response('{}', { status: 404 });
      }
      return new Response('{}', { status: 404 });
    };
    pool = require('../src/config/db');
    await require('../src/config/run-migrations').runStartupMigrations();
    const jwt = require('jsonwebtoken');
    sign = data => jwt.sign(data, process.env.JWT_SECRET, { expiresIn: '1h' });
    for (const email of ['mp-alumno@example.test', 'mp-otro@example.test']) {
      const u = (await pool.query("INSERT INTO usuarios(nombre,apellido,email) VALUES ('Pago','Prueba',$1) RETURNING id_usuario", [email])).rows[0];
      if (!alumno) { userId = u.id_usuario; alumno = sign(u); } else otro = sign(u);
    }
    const cat = (await pool.query("INSERT INTO categorias(nombre) VALUES ('Pagos prueba') RETURNING id_categoria")).rows[0].id_categoria;
    course = (await pool.query("INSERT INTO cursos(id_categoria,nombre,duracion_horas,precio,cupo) VALUES ($1,'Curso con pago en línea',40,1500,10) RETURNING id_curso", [cat])).rows[0].id_curso;
    const app = require('../src/app');
    app.use(require('express').static(require('path').resolve(__dirname, '../../frontend')));
    server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); origin = `http://127.0.0.1:${server.address().port}`;
  }, 60000);
  afterAll(async () => {
    global.fetch = realFetch;
    for (const key of MP_KEYS) { if (previousEnv[key] === undefined) delete process.env[key]; else process.env[key] = previousEnv[key]; }
    if (server) { server.closeIdleConnections(); await new Promise(resolve => server.close(resolve)); }
    if (pool) await pool.end();
  });

  test('pago aprobado: checkout correcto, webhook verificado, inscripción confirmada y aula habilitada', async () => {
    const id = await enrollment(1500);
    expect((await api(`/aula/mia/${id}`, { token: alumno })).status).toBe(403);

    const checkout = await api('/pagos/mio/mercado-pago', { method: 'POST', token: alumno, body: { id_inscripcion: id } });
    expect(checkout.status).toBe(201);
    expect(checkout.json.checkout_url).toBe('https://sandbox.mercadopago.com.mx/checkout/v1/redirect?pref_id=pref-1');
    const preference = mp.preferences.at(-1);
    expect(preference.items).toEqual([{ id: String(id), title: 'Curso YES EMS: Curso con pago en línea', quantity: 1, currency_id: 'MXN', unit_price: 1500 }]);
    expect(preference.payer.email).toBe('mp-alumno@example.test');
    expect(preference.notification_url).toBe('https://yesems-sistema-1.onrender.com/api/pagos/mercado-pago/webhook');
    expect(preference.back_urls.success).toMatch(new RegExp(`^https://yesems-web\\.onrender\\.com/pago\\.html\\?inscripcion=${id}&pago=\\d+&resultado=success$`));
    expect(preference.auto_return).toBe('approved');
    let [row] = await pagos(id);
    expect(row).toMatchObject({ estado: 'pendiente', metodo_pago: 'mercado_pago', mp_preference_id: 'pref-1', mp_status: 'pending', mp_external_reference: preference.external_reference });
    expect(Number(row.monto)).toBe(1500);

    // Volver a pulsar «Pagar» reanuda el mismo checkout, sin crear otra preferencia ni otro pago.
    const again = await api('/pagos/mio/mercado-pago', { method: 'POST', token: alumno, body: { id_inscripcion: id } });
    expect(again).toMatchObject({ status: 200, json: { checkout_url: checkout.json.checkout_url, existente: true } });
    expect(mp.preferences).toHaveLength(1);
    expect(await pagos(id)).toHaveLength(1);

    mpPayment(9000001, preference);
    // Sin firma, con firma de otra clave o con otro id: se rechaza antes de consultar a Mercado Pago.
    const queries = mp.paymentQueries;
    expect(await webhook(9000001, { sign: false })).toBe(401);
    expect(await webhook(9000001, { secret: 'clave-falsa' })).toBe(401);
    expect(mp.paymentQueries).toBe(queries);
    expect(await estado(id)).toBe('pendiente');

    expect(await webhook(9000001)).toBe(200);
    [row] = await pagos(id);
    expect(row).toMatchObject({ estado: 'completado', mp_status: 'approved', mp_payment_id: '9000001' });
    expect(await estado(id)).toBe('confirmada');
    // Mercado Pago reenvía notificaciones: repetirla no duplica nada.
    expect(await webhook(9000001)).toBe(200);
    expect(await pagos(id)).toHaveLength(1);

    expect((await api(`/aula/mia/${id}`, { token: alumno })).status).toBe(200);
    const own = await api(`/pagos/mio/${id}`, { token: alumno });
    expect(own.json.inscripcion.pagos[0]).toMatchObject({ estado: 'completado', metodo_pago: 'mercado_pago' });
    expect((await api('/pagos/mio/mercado-pago', { method: 'POST', token: alumno, body: { id_inscripcion: id } })).status).toBe(409);
  });

  test('pago rechazado se cancela y el alumno puede intentar de nuevo con otro checkout', async () => {
    const id = await enrollment(800);
    const first = await api('/pagos/mio/mercado-pago', { method: 'POST', token: alumno, body: { id_inscripcion: id } });
    expect(first.status).toBe(201);
    mpPayment(9000002, mp.preferences.at(-1), { status: 'rejected' });
    expect(await webhook(9000002)).toBe(200);
    expect((await pagos(id))[0]).toMatchObject({ estado: 'cancelado', mp_status: 'rejected' });
    expect(await estado(id)).toBe('pendiente');

    const retry = await api('/pagos/mio/mercado-pago', { method: 'POST', token: alumno, body: { id_inscripcion: id } });
    expect(retry.status).toBe(201);
    expect(retry.json.checkout_url).not.toBe(first.json.checkout_url);
    mpPayment(9000003, mp.preferences.at(-1));
    expect(await webhook(9000003)).toBe(200);
    expect(await estado(id)).toBe('confirmada');
  });

  test('pago en proceso (pendiente u OXXO) no confirma la inscripción hasta que se aprueba', async () => {
    const id = await enrollment(500);
    await api('/pagos/mio/mercado-pago', { method: 'POST', token: alumno, body: { id_inscripcion: id } });
    const preference = mp.preferences.at(-1);
    mpPayment(9000004, preference, { status: 'in_process' });
    expect(await webhook(9000004)).toBe(200);
    expect((await pagos(id))[0]).toMatchObject({ estado: 'pendiente', mp_status: 'in_process' });
    expect(await estado(id)).toBe('pendiente');
    mpPayment(9000004, preference, { status: 'approved' });
    expect(await webhook(9000004)).toBe(200);
    expect(await estado(id)).toBe('confirmada');
  });

  test('monto o moneda alterados no confirman el pago y quedan para revisión', async () => {
    const id = await enrollment(1200);
    await api('/pagos/mio/mercado-pago', { method: 'POST', token: alumno, body: { id_inscripcion: id } });
    const preference = mp.preferences.at(-1);
    mpPayment(9000005, preference, { transaction_amount: 1 });
    expect(await webhook(9000005)).toBe(200);
    expect((await pagos(id))[0]).toMatchObject({ estado: 'pendiente', mp_status: 'amount_mismatch' });
    mpPayment(9000006, preference, { currency_id: 'USD' });
    expect(await webhook(9000006)).toBe(200);
    expect((await pagos(id))[0].estado).toBe('pendiente');
    expect(await estado(id)).toBe('pendiente');
    // Un pago ajeno a YES EMS (otra referencia) se ignora sin tocar nada.
    mp.payments.set('9000007', { id: 9000007, status: 'approved', currency_id: 'MXN', transaction_amount: 1200, external_reference: 'otra-tienda' });
    expect(await webhook(9000007)).toBe(200);
    expect(await estado(id)).toBe('pendiente');
  });

  test('seguridad y fallos: inscripción ajena, Mercado Pago caído y servidor sin configurar', async () => {
    const id = await enrollment(700);
    expect((await api('/pagos/mio/mercado-pago', { method: 'POST', token: otro, body: { id_inscripcion: id } })).status).toBe(404);
    expect((await api('/pagos/mio/mercado-pago', { method: 'POST', body: { id_inscripcion: id } })).status).toBe(401);
    expect((await api('/pagos/mio/mercado-pago', { method: 'POST', token: alumno, body: { id_inscripcion: 'abc' } })).status).toBe(400);

    mp.failPreference = true;
    const down = await api('/pagos/mio/mercado-pago', { method: 'POST', token: alumno, body: { id_inscripcion: id } });
    mp.failPreference = false;
    expect(down.status).toBe(502);
    expect(JSON.stringify(down.json)).not.toContain('internal');
    // El intento fallido se cancela para que el alumno pueda reintentar.
    expect((await pagos(id))[0]).toMatchObject({ estado: 'cancelado', mp_status: 'preference_error' });
    expect((await api('/pagos/mio/mercado-pago', { method: 'POST', token: alumno, body: { id_inscripcion: id } })).status).toBe(201);

    expect(await webhook('abc')).toBe(400);
    delete process.env.MERCADOPAGO_WEBHOOK_SECRET;
    const offline = await enrollment(300);
    expect((await api('/pagos/mio/mercado-pago', { method: 'POST', token: alumno, body: { id_inscripcion: offline } })).status).toBe(503);
    expect(await webhook(9000008)).toBe(503);
    configure();
  });

  test('checkout abandonado: el alumno lo cancela y puede pagar por transferencia', async () => {
    const id = await enrollment(400);
    await api('/pagos/mio/mercado-pago', { method: 'POST', token: alumno, body: { id_inscripcion: id } });
    const [pending] = await pagos(id);
    // Otro alumno no puede cancelarlo; un pago que no es de Mercado Pago tampoco se cancela por aquí.
    expect((await api(`/pagos/mio/${pending.id_pago}/cancelar-mercado-pago`, { method: 'POST', token: otro })).status).toBe(404);
    expect((await api(`/pagos/mio/${pending.id_pago}/cancelar-mercado-pago`, { method: 'POST' })).status).toBe(401);
    const cancel = await api(`/pagos/mio/${pending.id_pago}/cancelar-mercado-pago`, { method: 'POST', token: alumno });
    expect(cancel.status).toBe(200);
    expect((await pagos(id))[0]).toMatchObject({ estado: 'cancelado', mp_status: 'abandoned' });
    expect((await api(`/pagos/mio/${pending.id_pago}/cancelar-mercado-pago`, { method: 'POST', token: alumno })).status).toBe(409);

    const form = new FormData();
    form.append('id_inscripcion', String(id)); form.append('metodo_pago', 'transferencia'); form.append('referencia', 'SPEI 1');
    form.append('comprobante', new Blob([Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n')], { type: 'application/pdf' }), 'recibo.pdf');
    const cash = await realFetch(`${origin}/api/pagos/mio`, { method: 'POST', headers: { Authorization: `Bearer ${alumno}` }, body: form });
    expect(cash.status).toBe(201); const transfer = (await cash.json()).pago;

    // El comprobante se puede retirar mientras siga pendiente, solo por su dueño, y luego elegir otro método.
    const retirar = (token) => api(`/pagos/mio/${transfer.id_pago}/retirar-comprobante`, { method: 'POST', token });
    expect((await retirar(otro)).status).toBe(404);
    expect((await api(`/pagos/mio/${pending.id_pago}/retirar-comprobante`, { method: 'POST', token: alumno })).status).toBe(404);
    expect((await retirar(alumno)).status).toBe(200);
    expect((await pagos(id)).find(p => p.id_pago === transfer.id_pago)).toMatchObject({ estado: 'cancelado', mp_status: 'withdrawn' });
    expect((await retirar(alumno)).status).toBe(409);

    // Desde la página del alumno ya no se registra efectivo.
    const cashForm = new FormData();
    cashForm.append('id_inscripcion', String(id)); cashForm.append('metodo_pago', 'efectivo');
    cashForm.append('comprobante', new Blob([Buffer.from('%PDF-1.4\n%%EOF\n')], { type: 'application/pdf' }), 'recibo.pdf');
    const cashTry = await realFetch(`${origin}/api/pagos/mio`, { method: 'POST', headers: { Authorization: `Bearer ${alumno}` }, body: cashForm });
    expect(cashTry.status).toBe(400); await cashTry.text();

    // Si de todos modos terminó pagando en Mercado Pago, el pago se registra y no se pierde dinero.
    mpPayment(9000010, mp.preferences.at(-1));
    expect(await webhook(9000010)).toBe(200);
    expect((await pagos(id))[0]).toMatchObject({ estado: 'completado', mp_payment_id: '9000010' });
  });

  test('con un pago ya iniciado en Mercado Pago no se permite cancelar', async () => {
    const id = await enrollment(350);
    await api('/pagos/mio/mercado-pago', { method: 'POST', token: alumno, body: { id_inscripcion: id } });
    mpPayment(9000011, mp.preferences.at(-1), { status: 'in_process' });
    expect(await webhook(9000011)).toBe(200);
    const [row] = await pagos(id);
    expect((await api(`/pagos/mio/${row.id_pago}/cancelar-mercado-pago`, { method: 'POST', token: alumno })).status).toBe(409);
  });

  test('credenciales de producción usan el checkout real (init_point), no el de pruebas', async () => {
    configure('APP_USR-0000-prueba');
    try {
      const id = await enrollment(900);
      const checkout = await api('/pagos/mio/mercado-pago', { method: 'POST', token: alumno, body: { id_inscripcion: id } });
      expect(checkout.json.checkout_url).toMatch(/^https:\/\/www\.mercadopago\.com\.mx\/checkout\//);
    } finally { configure(); }
  });

  test('panel admin: un pago con monto alterado aparece como urgente en la bandeja y en Pagos', async () => {
    const id = await enrollment(1100);
    await api('/pagos/mio/mercado-pago', { method: 'POST', token: alumno, body: { id_inscripcion: id } });
    mpPayment(9000013, mp.preferences.at(-1), { transaction_amount: 10 });
    expect(await webhook(9000013)).toBe(200);
    const adminRow = (await pool.query("INSERT INTO administradores(nombre,apellido,email,password_hash) VALUES ('Admin','Pagos','mp-admin@example.test','test-only') RETURNING id_administrador,nombre,apellido,email")).rows[0];
    const adminToken = sign({ id_administrador: adminRow.id_administrador });
    const browser = await require('./helpers/browser-client').startBrowser(origin);
    try {
      await browser.navigate(`${origin}/assets/yesems-logo.png`);
      await browser.evaluate(`localStorage.setItem('yesems_admin_token', ${JSON.stringify(adminToken)}); localStorage.setItem('yesems_administrador', ${JSON.stringify(JSON.stringify(adminRow))})`);
      await browser.navigate(`${origin}/admin.html`);
      await browser.waitFor(`document.querySelector('.admin-inbox-item.is-urgent')?.textContent.includes('Mercado Pago')`, 'pendiente urgente en la bandeja');
      expect(await browser.evaluate(`document.querySelector('#metric-students').textContent`)).not.toBe('0');
      const pending = (await pool.query("SELECT count(*)::int AS n FROM pagos WHERE estado='pendiente'")).rows[0].n;
      await browser.waitFor(`[...document.querySelectorAll('#admin-menu nav a')].some(a => a.textContent.includes('Pagos por validar') && a.querySelector('.nav-badge')?.textContent === '${pending}')`, 'contador de pagos en el menú');
      await browser.click('.admin-inbox-item.is-urgent .admin-inbox-action');
      await browser.waitFor(`new URL(location.href).searchParams.get('vista') === 'pagos' && document.querySelector('#payment-table tr.needs-review') !== null`, 'pago marcado para revisión');
      expect(await browser.evaluate(`[...document.querySelectorAll('#payment-table tr.needs-review')].some(row => row.textContent.includes('pago n.º 9000013'))`)).toBe(true);
      expect(await browser.evaluate(`document.querySelector('#payment-table tr.needs-review [data-payment]')`)).toBeNull();
      expect(browser.errors).toEqual([]);
    } finally { await browser.close(); }
  }, 60000);

  test('navegador: la página de pago abre Mercado Pago y al regresar muestra el pago confirmado', async () => {
    const id = await enrollment(650);
    const preferencesBefore = mp.preferences.length;
    const browser = await require('./helpers/browser-client').startBrowser(origin);
    try {
      await browser.navigate(`${origin}/assets/yesems-logo.png`);
      await browser.evaluate(`localStorage.setItem('yesems_token', ${JSON.stringify(alumno)})`);
      await browser.navigate(`${origin}/pago.html?inscripcion=${id}&v=1`);
      await browser.waitFor(`!document.querySelector('#payment-layout').hidden`, 'página de pago');
      expect(await browser.evaluate(`document.querySelector('#payment-amount').textContent`)).toContain('650');
      await browser.click('#method-mercado-pago');
      expect(await browser.evaluate(`document.querySelector('#submit-button').textContent`)).toBe('Pagar con Mercado Pago');
      expect(await browser.evaluate(`document.querySelector('#receipt').required`)).toBe(false);
      await browser.click('#submit-button');
      // La prueba bloquea salir a internet: basta con comprobar que el navegador intentó abrir el checkout.
      const end = Date.now() + 15000;
      while (!browser.blockedExternal.includes('https://sandbox.mercadopago.com.mx') && Date.now() < end) await new Promise(r => setTimeout(r, 80));
      expect(browser.blockedExternal).toContain('https://sandbox.mercadopago.com.mx');

      // Regresa sin pagar: ve «Cambiar método de pago», lo usa y el formulario vuelve a quedar disponible.
      await browser.navigate(`${origin}/pago.html?inscripcion=${id}&v=2`);
      await browser.waitFor(`document.querySelector('#mercado-pago-switch') !== null`, 'botón para cambiar de método');
      await browser.click('#mercado-pago-switch');
      await browser.waitFor(`document.querySelector('.ui-dialog .ui-button.is-primary') !== null`, 'confirmación');
      await browser.click('.ui-dialog .ui-button.is-primary');
      await browser.waitFor(`location.search === '?inscripcion=${id}' && !document.querySelector('#payment-layout').hidden && !document.querySelector('#submit-button').disabled`, 'formulario disponible de nuevo');
      expect(await browser.evaluate(`document.querySelector('#form-message').textContent`)).toBe('');
      expect((await pagos(id))[0]).toMatchObject({ estado: 'cancelado', mp_status: 'abandoned' });

      // Un rechazo de tarjeta muestra un mensaje propio, no el de comprobantes.
      await browser.click('#method-mercado-pago');
      await browser.click('#submit-button');
      const end2 = Date.now() + 15000;
      while (mp.preferences.length < 2 + preferencesBefore && Date.now() < end2) await new Promise(r => setTimeout(r, 80));
      mpPayment(9000012, mp.preferences.at(-1), { status: 'rejected' });
      expect(await webhook(9000012)).toBe(200);
      await browser.navigate(`${origin}/pago.html?inscripcion=${id}&pago=1&resultado=failure`);
      await browser.waitFor(`document.querySelector('#form-message').textContent.includes('Mercado Pago no aprobó')`, 'mensaje de rechazo');

      await browser.click('#method-mercado-pago');
      await browser.click('#submit-button');
      const end3 = Date.now() + 15000;
      while (mp.preferences.length < 3 + preferencesBefore && Date.now() < end3) await new Promise(r => setTimeout(r, 80));
      mpPayment(9000009, mp.preferences.at(-1));
      expect(await webhook(9000009)).toBe(200);
      const row = (await pagos(id)).at(-1);
      await browser.navigate(`${origin}/pago.html?inscripcion=${id}&pago=${row.id_pago}&resultado=success`);
      await browser.waitFor(`document.querySelector('#form-message').textContent === 'Tu pago ya está confirmado.'`, 'pago confirmado al regresar');
      expect(await browser.evaluate(`document.querySelector('#submit-button').disabled`)).toBe(true);
    } finally { await browser.close(); }
  }, 60000);
});
