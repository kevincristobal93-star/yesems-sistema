const { createCorsOptions } = require('../src/config/cors-options');

function checkOrigin(options, origin) {
  return new Promise((resolve, reject) => {
    options.origin(origin, (error, allowed) => error ? reject(error) : resolve(allowed));
  });
}

describe('CORS por lista explícita de orígenes', () => {
  test('en producción permite solo el frontend confirmado y los orígenes HTTPS configurados', async () => {
    const options = createCorsOptions({
      nodeEnv: 'production',
      configuredOrigins: 'https://portal.example.test, https://admin.example.test',
    });

    expect(await checkOrigin(options, 'https://yesems-web.onrender.com')).toBe(true);
    expect(await checkOrigin(options, 'https://portal.example.test')).toBe(true);
    expect(await checkOrigin(options, 'https://unknown.example.test')).toBe(false);
    expect(await checkOrigin(options, 'http://localhost:5500')).toBe(false);
    expect(await checkOrigin(options, undefined)).toBe(false);
  });

  test('en desarrollo permite los puertos locales documentados', async () => {
    const options = createCorsOptions({ nodeEnv: 'development', configuredOrigins: '' });

    expect(await checkOrigin(options, 'http://localhost:5500')).toBe(true);
    expect(await checkOrigin(options, 'http://127.0.0.1:5173')).toBe(true);
  });

  test('rechaza URL con ruta, comodines o HTTP no local en la configuración', () => {
    for (const configuredOrigins of [
      'https://example.test/path',
      'https://*.example.test',
      'http://example.test',
    ]) {
      expect(() => createCorsOptions({ nodeEnv: 'production', configuredOrigins })).toThrow(/CORS_ORIGINS/);
    }
    expect(() => createCorsOptions({ nodeEnv: 'production', configuredOrigins: 'http://localhost:5500' })).toThrow(/CORS_ORIGINS/);
  });
});
