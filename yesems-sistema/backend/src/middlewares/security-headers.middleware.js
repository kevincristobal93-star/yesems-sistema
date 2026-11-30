const PRODUCTION_HSTS = 'max-age=15552000';

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  // Render terminates HTTPS before Express. HSTS is sent only in production;
  // it intentionally omits includeSubDomains until every subdomain is audited.
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', PRODUCTION_HSTS);
  }

  next();
}

module.exports = securityHeaders;
