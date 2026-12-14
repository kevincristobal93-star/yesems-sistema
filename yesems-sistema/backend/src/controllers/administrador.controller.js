const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { descargarComprobante } = require('../services/constancia-download.service');
const adminModel = require('../models/administrador.model');
const { sendError, sendInternalError, positiveId } = require('../utils/http-error');

const SALT_ROUNDS = 10;

const listarPagosPendientes = async (req, res) => {
  try {
    const resultado = await adminModel.obtenerPagosPendientes();
    res.json({ ok: true, pagos: resultado });
  } catch (error) {
    sendInternalError(res, error, 'Error al listar pagos pendientes');
  }
};

const validarPago = async (req, res) => {
  try {
    const { estado } = req.body;
    if (!['completado', 'cancelado'].includes(estado)) {
      return res.status(400).json({ ok: false, mensaje: 'estado debe ser completado o cancelado' });
    }
    const resultado = await adminModel.validarPago(req.params.id, estado);
    if (!resultado) return res.status(404).json({ ok: false, mensaje: 'Pago pendiente no encontrado' });
    res.json({ ok: true, pago: resultado });
  } catch (error) {
    console.error('Error al validar pago:', error);
    sendError(res, error);
  }
};

const descargarComprobantePago = async (req, res) => {
  try {
    positiveId(req.params.id);
    const pago = await require('../models/pago.model').obtenerPagoPorId(req.params.id);
    if (!pago) return res.status(404).json({ ok: false, mensaje: 'Pago no encontrado' });
    if (!pago.comprobante_url) return res.status(404).json({ ok: false, mensaje: 'Este pago no tiene comprobante adjunto' });
    await descargarComprobante(res, pago.comprobante_url);
  } catch (error) {
    sendError(res, error);
  }
};

const cancelarInscripcionAdmin = async (req, res) => {
  try {
    const resultado = await adminModel.cancelarInscripcionAdmin(req.params.id);
    if (!resultado) return res.status(404).json({ ok: false, mensaje: 'Inscripción no encontrada o ya cancelada' });
    res.json({ ok: true, mensaje: 'Inscripción cancelada', inscripcion: resultado });
  } catch (error) {
    console.error('Error al cancelar inscripción:', error);
    sendError(res, error);
  }
};

const obtenerResumen = async (req, res) => {
  try {
    const resultado = await adminModel.obtenerResumenPanel();
    res.json({ ok: true, ...resultado });
  } catch (error) {
    sendInternalError(res, error, 'Error al obtener resumen administrativo');
  }
};

const obtenerReportes = async (req, res) => {
  try {
    const reportes = await adminModel.obtenerReportesIniciales();
    res.json({ ok: true, reportes });
  } catch (error) {
    sendInternalError(res, error, 'Error al obtener reportes');
  }
};

const listarAdministradores = async (req, res) => {
  try {
    const administradores = await adminModel.obtenerAdministradores();
    res.json({ ok: true, administradores });
  } catch (error) {
    sendInternalError(res, error, 'Error al listar administradores');
  }
};

// Clave de administrador: 3 a 40 letras, números, punto, guion o guion bajo; no distingue mayúsculas.
const CLAVE_VALIDA = /^[a-z0-9._-]{3,40}$/i;
const texto = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// POST /api/administradores/registrar
const registrarAdmin = async (req, res) => {
  try {
    const nombre = texto(req.body.nombre, 100);
    const apellido = texto(req.body.apellido, 100);
    const clave = texto(req.body.clave, 41).toLowerCase();
    const { password } = req.body;

    if (!nombre || !apellido || !clave || typeof password !== 'string' || !password) {
      return res.status(400).json({ ok: false, mensaje: 'Nombre, apellido, clave de administrador y contraseña son obligatorios' });
    }
    if (!CLAVE_VALIDA.test(clave)) {
      return res.status(400).json({ ok: false, mensaje: 'La clave debe tener de 3 a 40 caracteres: letras sin acentos, números, punto, guion o guion bajo' });
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ ok: false, mensaje: 'La contraseña debe tener entre 8 y 128 caracteres' });
    }

    const password_hash = await bcrypt.hash(password, SALT_ROUNDS);
    const nuevoAdmin = await adminModel.crearAdmin({ nombre, apellido, clave, password_hash });

    res.status(201).json({ ok: true, administrador: nuevoAdmin });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ ok: false, mensaje: 'Esa clave de administrador ya está en uso. Elige otra.' });
    }
    sendInternalError(res, error, 'Error al registrar administrador');
  }
};

// POST /api/administradores/login: clave de administrador (o correo de cuentas anteriores) y contraseña.
const login = async (req, res) => {
  try {
    const identificador = texto(req.body.clave ?? req.body.email, 150);
    const { password } = req.body;

    if (!identificador || typeof password !== 'string' || !password) {
      return res.status(400).json({ ok: false, mensaje: 'Escribe tu clave de administrador y tu contraseña' });
    }

    const admin = await adminModel.obtenerAdminParaAcceso(identificador);
    if (!admin || !admin.activo) {
      return res.status(401).json({ ok: false, mensaje: 'Clave o contraseña incorrecta' });
    }

    const passwordValido = await bcrypt.compare(password, admin.password_hash);
    if (!passwordValido) {
      return res.status(401).json({ ok: false, mensaje: 'Clave o contraseña incorrecta' });
    }

    const token = jwt.sign(
      { id_administrador: admin.id_administrador, clave: admin.clave },
      process.env.JWT_SECRET,
      { expiresIn: '8h' }
    );

    res.json({
      ok: true,
      token,
      administrador: {
        id_administrador: admin.id_administrador,
        nombre: admin.nombre,
        apellido: admin.apellido,
        clave: admin.clave,
        email: admin.email,
      },
    });
  } catch (error) {
    sendInternalError(res, error, 'Error al iniciar sesión de administrador');
  }
};

// PATCH /api/administradores/mi-contrasena: cada administrador cambia la suya con la actual.
const cambiarMiPassword = async (req, res) => {
  try {
    const { actual, nueva } = req.body;
    if (typeof actual !== 'string' || typeof nueva !== 'string' || !actual || !nueva) {
      return res.status(400).json({ ok: false, mensaje: 'Escribe tu contraseña actual y la nueva' });
    }
    if (nueva.length < 8 || nueva.length > 128) {
      return res.status(400).json({ ok: false, mensaje: 'La nueva contraseña debe tener entre 8 y 128 caracteres' });
    }
    const id = Number(req.admin?.id_administrador);
    const hash = await adminModel.obtenerHashPorId(id);
    if (!hash || !(await bcrypt.compare(actual, hash))) {
      return res.status(400).json({ ok: false, mensaje: 'La contraseña actual no es correcta' });
    }
    await adminModel.actualizarPassword(id, await bcrypt.hash(nueva, SALT_ROUNDS));
    res.json({ ok: true, mensaje: 'Contraseña actualizada' });
  } catch (error) {
    sendInternalError(res, error, 'Error al cambiar la contraseña');
  }
};

const desactivarAdmin = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ ok: false, error: 'ID inválido' });
    }

    const idAdministradorActual = Number(req.admin?.id_administrador);
    if (!Number.isInteger(idAdministradorActual)) {
      return res.status(401).json({ ok: false, error: 'Sesión administrativa inválida' });
    }
    if (id === idAdministradorActual) {
      return res.status(400).json({ ok: false, mensaje: 'No puedes desactivar tu propia cuenta' });
    }

    const existente = await adminModel.obtenerAdminPorId(id);
    if (!existente) {
      return res.status(404).json({ ok: false, mensaje: 'Administrador no encontrado' });
    }
    if (!existente.activo) {
      return res.status(400).json({ ok: false, mensaje: 'La cuenta administrativa ya está desactivada' });
    }

    const totalActivos = await adminModel.contarAdministradoresActivos();
    if (totalActivos <= 1) {
      return res.status(400).json({ ok: false, mensaje: 'No se puede desactivar la última cuenta de administrador activa' });
    }

    const desactivado = await adminModel.desactivarAdmin(id);
    res.json({ ok: true, mensaje: 'Administrador desactivado', administrador: desactivado });
  } catch (error) {
    sendInternalError(res, error, 'Error al desactivar administrador');
  }
};

module.exports = {
  cambiarMiPassword,
  listarPagosPendientes,
  validarPago,
  descargarComprobantePago,
  cancelarInscripcionAdmin,
  obtenerResumen,
  obtenerReportes,
  listarAdministradores,
  registrarAdmin,
  login,
  desactivarAdmin,
};
