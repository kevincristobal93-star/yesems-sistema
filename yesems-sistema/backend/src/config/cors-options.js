const PRODUCTION_ORIGINS = ['https://yesems-web.onrender.com'];
const DEVELOPMENT_PORTS = [3000, 4173, 5173, 5500, 8080];

function normalizeConfiguredOrigin(value, { allowLocalHttp = false } = {}) {
  const raw = value.trim();
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('CORS_ORIGINS debe contener orígenes HTTPS exactos (HTTP solo se permite para localhost).');
  }
  const isLocalHttp = allowLocalHttp && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);

  if (raw.includes('*') || (url.protocol !== 'https:' && !isLocalHttp) || url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw new Error('CORS_ORIGINS debe contener orígenes HTTPS exactos (HTTP solo se permite para localhost).');
  }

  return url.origin;
}

function createCorsOptions({
  nodeEnv = process.env.NODE_ENV,
  configuredOrigins = process.env.CORS_ORIGINS || '',
} = {}) {
  const allowedOrigins = new Set(PRODUCTION_ORIGINS);

  if (nodeEnv !== 'production') {
    for (const port of DEVELOPMENT_PORTS) {
      allowedOrigins.add(`http://localhost:${port}`);
      allowedOrigins.add(`http://127.0.0.1:${port}`);
    }
  }

  for (const value of configuredOrigins.split(',')) {
    if (value.trim()) {
      allowedOrigins.add(normalizeConfiguredOrigin(value, { allowLocalHttp: nodeEnv !== 'production' }));
    }
  }

  return {
    origin(origin, callback) {
      // Requests without Origin (for example, internal service calls) do not
      // need CORS headers. Browsers are allowed only from the explicit list.
      callback(null, typeof origin === 'string' && allowedOrigins.has(origin));
    },
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    maxAge: 600,
  };
}

module.exports = { createCorsOptions };
