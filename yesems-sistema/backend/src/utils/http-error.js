function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

const INTERNAL_ERROR_MESSAGE = 'No fue posible completar la operación. Intenta nuevamente.';

function sendInternalError(res, error, context = 'Error interno', field = 'error', extra = {}, statusCode = 500) {
  if (res.headersSent) return;
  const code = typeof error?.code === 'string' && /^[A-Z0-9_]{2,32}$/.test(error.code)
    ? error.code
    : 'UNKNOWN';
  console.error(context, code);
  const status = Number.isInteger(statusCode) && statusCode >= 500 ? statusCode : 500;
  res.status(status).json({ ...extra, ok: false, [field]: INTERNAL_ERROR_MESSAGE });
}

function positiveId(value) {
  if (!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) > 2147483647) {
    throw httpError(400, 'ID inválido');
  }
  return Number(value);
}

function sendError(res, error) {
  if (res.headersSent) return;
  if (!error.statusCode || error.statusCode >= 500) {
    return sendInternalError(res, error, 'Error al procesar la solicitud', 'mensaje', {}, error.statusCode || 500);
  }
  res.status(error.statusCode).json({ ok: false, mensaje: error.message });
}

function validateIdParam(req, res, next, value) {
  try { positiveId(value); next(); } catch (error) { sendError(res, error); }
}

module.exports = { httpError, positiveId, sendError, sendInternalError, INTERNAL_ERROR_MESSAGE, validateIdParam };
