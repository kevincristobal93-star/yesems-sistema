const pagoModel = require('../models/pago.model');
const pool = require('../config/db');
const { guardarArchivoPermanente } = require('../services/storage.service');
const { descargarComprobante } = require('../services/constancia-download.service');
const { withEnrollmentLock } = require('../models/seguimiento.model');
const { positiveId, httpError, sendError, sendInternalError } = require('../utils/http-error');
const fs = require('fs/promises');
const crypto = require('crypto');
const mercadoPago = require('../services/mercado-pago.service');
const mercadoPagoModel = require('../models/mercado-pago.model');

const METODOS_VALIDOS = ['efectivo', 'transferencia'];
// Desde su página de pago el alumno solo registra transferencias; el efectivo lo registra administración.
const METODOS_ALUMNO = ['transferencia'];
const ESTADOS_VALIDOS = ['pendiente', 'completado', 'cancelado'];

const obtenerPagoPropio = async (req, res) => {
  try {
    const { id_inscripcion } = req.params;
    positiveId(id_inscripcion);
    const resultado = await pool.query(
      `SELECT i.id_inscripcion, i.monto_total, i.estado AS estado_inscripcion,
              c.nombre AS curso_nombre, c.descripcion AS curso_descripcion, c.catalogo_clave AS curso_clave,
              h.modalidad AS disponibilidad_modalidad, h.dia_semana AS disponibilidad_dia,
              h.hora_inicio AS disponibilidad_hora_inicio, h.hora_fin AS disponibilidad_hora_fin,
              h.informacion_adicional AS disponibilidad_informacion, h.notas AS disponibilidad_notas,
              u.folio,
              COALESCE(json_agg(json_build_object(
                'id_pago', p.id_pago, 'monto', p.monto, 'metodo_pago', p.metodo_pago,
                'referencia', p.referencia, 'comprobante_url', p.comprobante_url, 'estado', p.estado, 'fecha_pago', p.fecha_pago,
                'mp_checkout_url', p.mp_checkout_url, 'mp_status', p.mp_status, 'mp_payment_id', p.mp_payment_id
              ) ORDER BY p.fecha_pago) FILTER (WHERE p.id_pago IS NOT NULL), '[]') AS pagos
       FROM inscripciones i
       JOIN cursos c ON c.id_curso = i.id_curso
       JOIN usuarios u ON u.id_usuario = i.id_usuario
       LEFT JOIN horarios h ON h.id_horario = i.id_horario
       LEFT JOIN pagos p ON p.id_inscripcion = i.id_inscripcion
       WHERE i.id_inscripcion = $1 AND i.id_usuario = $2
       GROUP BY i.id_inscripcion, c.nombre, c.descripcion, c.catalogo_clave, h.modalidad, h.dia_semana, h.hora_inicio,
                h.hora_fin, h.informacion_adicional, h.notas, u.folio`,
      [id_inscripcion, req.admin.id_usuario]
    );
    if (!resultado.rows[0]) return res.status(404).json({ ok: false, mensaje: 'Inscripción no encontrada' });
    res.json({ ok: true, inscripcion: resultado.rows[0] });
  } catch (error) {
    console.error('Error al obtener pago propio:', error);
    sendError(res, error);
  }
};

const crearCheckoutMercadoPago = async (req, res) => {
  let paymentId = null;
  try {
    const { id_inscripcion } = req.body;
    positiveId(id_inscripcion);
    if (!mercadoPago.getConfiguration()) throw httpError(503, 'El pago en línea aún no está habilitado. Contacta a YES EMS.');
    const externalReference = `yesems-${crypto.randomUUID()}`;
    const attempt = await mercadoPagoModel.prepararPago({
      idInscripcion: id_inscripcion,
      idUsuario: req.admin.id_usuario,
      externalReference,
    });
    if (attempt.checkoutUrl) return res.json({ ok: true, checkout_url: attempt.checkoutUrl, existente: true });
    paymentId = attempt.payment.id_pago;
    const preference = await mercadoPago.createPreference({
      paymentId,
      enrollmentId: id_inscripcion,
      amount: attempt.amount,
      courseName: attempt.courseName,
      email: attempt.email,
      externalReference,
    });
    await mercadoPagoModel.guardarPreferencia({ idPago: paymentId, preferenceId: preference.id, checkoutUrl: preference.checkoutUrl });
    res.status(201).json({ ok: true, checkout_url: preference.checkoutUrl });
  } catch (error) {
    if (paymentId) await mercadoPagoModel.cancelarPreparacion(paymentId).catch(() => {});
    sendError(res, error);
  }
};

const cancelarCheckoutMercadoPago = async (req, res) => {
  try {
    const idPago = positiveId(req.params.id);
    await mercadoPagoModel.cancelarCheckoutPropio({ idPago, idUsuario: req.admin.id_usuario });
    res.json({ ok: true, mensaje: 'Pago en línea cancelado. Ya puedes elegir otro método.' });
  } catch (error) {
    sendError(res, error);
  }
};

// El alumno retira su comprobante pendiente para cambiar de método o subir uno corregido.
// Solo mientras administración no lo haya revisado; el archivo se conserva en el registro.
const retirarComprobantePropio = async (req, res) => {
  try {
    const idPago = positiveId(req.params.id);
    const found = (await pool.query(
      `SELECT p.id_inscripcion FROM pagos p JOIN inscripciones i ON i.id_inscripcion = p.id_inscripcion
       WHERE p.id_pago = $1 AND i.id_usuario = $2 AND p.metodo_pago IN ('efectivo', 'transferencia')`,
      [idPago, req.admin.id_usuario])).rows[0];
    if (!found) throw httpError(404, 'Pago no encontrado');
    await withEnrollmentLock(found.id_inscripcion, async (client) => {
      const result = await client.query(
        `UPDATE pagos SET estado = 'cancelado', mp_status = 'withdrawn'
         WHERE id_pago = $1 AND estado = 'pendiente' RETURNING id_pago`, [idPago]);
      if (!result.rowCount) throw httpError(409, 'Este comprobante ya fue revisado por administración y no se puede retirar.');
    });
    res.json({ ok: true, mensaje: 'Comprobante retirado. Ya puedes elegir otro método.' });
  } catch (error) {
    sendError(res, error);
  }
};

const webhookMercadoPago = async (req, res) => {
  try {
    const type = req.query.type || req.query.topic || req.body?.type;
    if (type !== 'payment') return res.sendStatus(200);
    const paymentId = String(req.query['data.id'] || req.body?.data?.id || '');
    if (!/^\d{1,30}$/.test(paymentId)) return res.sendStatus(400);
    const config = mercadoPago.getConfiguration();
    if (!config) return res.sendStatus(503);
    const signatureValid = mercadoPago.verifyWebhookSignature({
      signature: req.headers['x-signature'],
      requestId: req.headers['x-request-id'],
      dataId: paymentId,
      secret: config.webhookSecret,
    });
    if (!signatureValid) return res.sendStatus(401);

    const payment = await mercadoPago.getPayment(paymentId);
    if (String(payment.id) !== paymentId) return res.sendStatus(400);
    const result = await mercadoPagoModel.procesarPagoVerificado(payment);
    if (!result.matched) return res.sendStatus(200);
    if (result.mismatch) console.error('Mercado Pago requiere revisión manual para pago de inscripción.');
    return res.sendStatus(200);
  } catch (error) {
    console.error('No se pudo procesar una notificación de Mercado Pago:', error.statusCode || error.code || 'ERROR');
    return res.sendStatus(500);
  }
};

const crearPagoPropio = async (req, res) => {
  let guardado = false;
  try {
    const { id_inscripcion, metodo_pago, referencia } = req.body;
    positiveId(id_inscripcion);
    if (!METODOS_ALUMNO.includes(metodo_pago)) {
      throw httpError(400, 'Desde aquí solo puedes registrar una transferencia bancaria o pagar con Mercado Pago.');
    }
    if (!req.file) {
      throw httpError(400, 'Adjunta el comprobante de pago en PDF, JPG o PNG.');
    }
    if (referencia != null && (typeof referencia !== 'string' || referencia.length > 100)) throw httpError(400, 'Referencia inválida');
    const pago = await withEnrollmentLock(id_inscripcion, async (client) => {
      const inscripcion = (await client.query(
        'SELECT id_inscripcion, monto_total, estado, concluida_at FROM inscripciones WHERE id_inscripcion = $1 AND id_usuario = $2',
        [id_inscripcion, req.admin.id_usuario]
      )).rows[0];
      if (!inscripcion) throw httpError(404, 'Inscripción no encontrada');
      await pagoModel.comprobarInscripcionAbierta(client, id_inscripcion);
      const pendiente = await client.query("SELECT 1 FROM pagos WHERE id_inscripcion = $1 AND estado = 'pendiente'", [id_inscripcion]);
      if (pendiente.rowCount) throw httpError(409, 'Ya tienes un pago pendiente de validación para esta inscripción');
      const saldo = (await client.query(`SELECT $2::numeric - COALESCE(SUM(monto), 0) AS saldo
        FROM pagos WHERE id_inscripcion = $1 AND estado = 'completado'`, [id_inscripcion, inscripcion.monto_total])).rows[0].saldo;
      if (Number(saldo) <= 0) throw httpError(409, 'La inscripción ya está pagada');
      const comprobanteUrl = req.file
        ? (await guardarArchivoPermanente(req.file.path, 'yesems/comprobantes')) || `/uploads/comprobantes/${req.file.filename}`
        : null;
      return (await client.query(
        `INSERT INTO pagos (id_inscripcion, monto, metodo_pago, referencia, comprobante_url, estado)
         VALUES ($1, $2, $3, $4, $5, 'pendiente') RETURNING *`,
        [id_inscripcion, saldo, metodo_pago, referencia?.trim() || null, comprobanteUrl]
      )).rows[0];
    });
    guardado = true;
    res.status(201).json({ ok: true, pago });
  } catch (error) {
    sendError(res, error);
  } finally {
    if (!guardado && req.file) await fs.unlink(req.file.path).catch(() => {});
  }
};

const descargarComprobantePropio = async (req, res) => {
  try {
    const resultado = await pool.query(
      `SELECT p.comprobante_url FROM pagos p
       JOIN inscripciones i ON i.id_inscripcion = p.id_inscripcion
       WHERE p.id_pago = $1 AND i.id_usuario = $2`,
      [req.params.id, req.admin.id_usuario]
    );
    const pago = resultado.rows[0];
    if (!pago) return res.status(404).json({ ok: false, mensaje: 'Pago no encontrado' });
    if (!pago.comprobante_url) return res.status(404).json({ ok: false, mensaje: 'Este pago no tiene comprobante adjunto' });
    await descargarComprobante(res, pago.comprobante_url);
  } catch (error) {
    sendError(res, error);
  }
};

const listarPagos = async (req, res) => {
  try {
    const { id_inscripcion } = req.query;
    const pagos = id_inscripcion
      ? await pagoModel.obtenerPagosPorInscripcion(id_inscripcion)
      : await pagoModel.obtenerPagos();
    res.json({ ok: true, pagos });
  } catch (error) {
    sendInternalError(res, error, 'Error al listar pagos');
  }
};

const obtenerPago = async (req, res) => {
  try {
    const { id } = req.params;
    const pago = await pagoModel.obtenerPagoPorId(id);
    if (!pago) {
      return res.status(404).json({ ok: false, mensaje: 'Pago no encontrado' });
    }
    res.json({ ok: true, pago });
  } catch (error) {
    sendInternalError(res, error, 'Error al obtener pago');
  }
};

const crearPago = async (req, res) => {
  try {
    const { id_inscripcion, monto, metodo_pago, referencia, estado } = req.body;

    if (!id_inscripcion || !monto || !metodo_pago) {
      return res.status(400).json({ ok: false, mensaje: 'id_inscripcion, monto y metodo_pago son obligatorios' });
    }
    if (!METODOS_VALIDOS.includes(metodo_pago)) {
      return res.status(400).json({ ok: false, mensaje: `metodo_pago debe ser uno de: ${METODOS_VALIDOS.join(', ')}` });
    }
    if (estado && !ESTADOS_VALIDOS.includes(estado)) {
      return res.status(400).json({ ok: false, mensaje: `estado debe ser uno de: ${ESTADOS_VALIDOS.join(', ')}` });
    }

    const nuevo = await pagoModel.crearPago({ id_inscripcion, monto, metodo_pago, referencia, estado });
    res.status(201).json({ ok: true, pago: nuevo });
  } catch (error) {
    if (error.statusCode) return sendError(res, error);
    if (error.code === '23503') {
      return res.status(400).json({ ok: false, mensaje: 'id_inscripcion no existe' });
    }
    if (error.code === '23514') {
      return res.status(400).json({ ok: false, mensaje: 'monto debe ser mayor a 0' });
    }
    sendInternalError(res, error, 'Error al crear pago');
  }
};

const actualizarPago = async (req, res) => {
  try {
    const { id } = req.params;
    const { monto, metodo_pago, referencia } = req.body;

    const existente = await pagoModel.obtenerPagoPorId(id);
    if (!existente) {
      return res.status(404).json({ ok: false, mensaje: 'Pago no encontrado' });
    }
    if (metodo_pago && !METODOS_VALIDOS.includes(metodo_pago)) {
      return res.status(400).json({ ok: false, mensaje: `metodo_pago debe ser uno de: ${METODOS_VALIDOS.join(', ')}` });
    }

    const actualizado = await pagoModel.actualizarPago(id, { monto, metodo_pago, referencia });
    res.json({ ok: true, pago: actualizado });
  } catch (error) {
    console.error('Error al actualizar pago:', error);
    sendError(res, error);
  }
};

// PATCH /api/pagos/:id/estado  { "estado": "completado" }
const cambiarEstado = async (req, res) => {
  try {
    const { id } = req.params;
    const { estado } = req.body;

    if (!ESTADOS_VALIDOS.includes(estado)) {
      return res.status(400).json({ ok: false, mensaje: `estado debe ser uno de: ${ESTADOS_VALIDOS.join(', ')}` });
    }

    const existente = await pagoModel.obtenerPagoPorId(id);
    if (!existente) {
      return res.status(404).json({ ok: false, mensaje: 'Pago no encontrado' });
    }

    const actualizado = await pagoModel.actualizarEstadoPago(id, estado);
    res.json({ ok: true, pago: actualizado });
  } catch (error) {
    console.error('Error al cambiar estado del pago:', error);
    sendError(res, error);
  }
};

// GET /api/pagos/resumen/:id_inscripcion
const resumenPorInscripcion = async (req, res) => {
  try {
    const { id_inscripcion } = req.params;
    const resumen = await pagoModel.obtenerResumenPago(id_inscripcion);
    if (!resumen) {
      return res.status(404).json({ ok: false, mensaje: 'Inscripción no encontrada' });
    }
    res.json({ ok: true, resumen });
  } catch (error) {
    sendInternalError(res, error, 'Error al obtener resumen de pago');
  }
};

module.exports = {
  crearCheckoutMercadoPago,
  cancelarCheckoutMercadoPago,
  retirarComprobantePropio,
  webhookMercadoPago,
  obtenerPagoPropio,
  crearPagoPropio,
  descargarComprobantePropio,
  listarPagos,
  obtenerPago,
  crearPago,
  actualizarPago,
  cambiarEstado,
  resumenPorInscripcion,
};
