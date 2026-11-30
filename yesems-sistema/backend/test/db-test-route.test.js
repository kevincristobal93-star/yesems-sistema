jest.mock('../src/config/db', () => ({ query: jest.fn() }));

const pool = require('../src/config/db');
const app = require('../src/app');

describe('endpoint de diagnóstico de base de datos', () => {
  let server;
  let origin;

  beforeAll(async () => {
    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    origin = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
  });

  test('ya no expone el nombre de la base ni ejecuta consultas anónimas', async () => {
    const response = await fetch(`${origin}/api/db-test`);
    const body = await response.text();

    expect(response.status).toBe(404);
    expect(body).not.toContain('current_database');
    expect(body).not.toContain('DATABASE_URL');
    expect(pool.query).not.toHaveBeenCalled();
  });

  test('el health check público continúa disponible sin información de base de datos', async () => {
    const response = await fetch(`${origin}/api/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, mensaje: 'API YES EMS funcionando' });
    expect(pool.query).not.toHaveBeenCalled();
  });
});
