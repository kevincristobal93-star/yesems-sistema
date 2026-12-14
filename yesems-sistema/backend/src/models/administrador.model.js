const pool = require('../config/db');

const PUBLIC_FIELDS = 'id_administrador, nombre, apellido, clave, email, activo, created_at';
const obtenerAdministradores = async () => (await pool.query(`SELECT ${PUBLIC_FIELDS} FROM administradores WHERE activo = true ORDER BY nombre ASC, apellido ASC`)).rows;
const obtenerAdminPorEmail = async (email) => (await pool.query('SELECT * FROM administradores WHERE email = $1', [email])).rows[0];
// Acceso: primero por clave de administrador; el correo se acepta para cuentas anteriores.
const obtenerAdminParaAcceso = async (identificador) => (await pool.query(
  `SELECT * FROM administradores WHERE lower(clave) = lower($1) OR lower(email) = lower($1)
   ORDER BY (lower(clave) = lower($1)) DESC NULLS LAST LIMIT 1`, [identificador])).rows[0];
const obtenerAdminPorId = async (id) => (await pool.query(`SELECT ${PUBLIC_FIELDS} FROM administradores WHERE id_administrador = $1`, [id])).rows[0];
const obtenerHashPorId = async (id) => (await pool.query('SELECT password_hash FROM administradores WHERE id_administrador = $1 AND activo = true', [id])).rows[0]?.password_hash;
const actualizarPassword = async (id, password_hash) => (await pool.query(
  'UPDATE administradores SET password_hash = $2 WHERE id_administrador = $1 AND activo = true RETURNING id_administrador', [id, password_hash])).rowCount > 0;

const crearAdmin = async ({ nombre, apellido, clave, email = null, password_hash }) => {
  const resultado = await pool.query(
    `INSERT INTO administradores (nombre, apellido, clave, email, password_hash)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${PUBLIC_FIELDS}`,
    [nombre, apellido, clave, email, password_hash]
  );
  return resultado.rows[0];
};

const desactivarAdmin = async (id) => {
  const resultado = await pool.query(
    `UPDATE administradores SET activo = false WHERE id_administrador = $1 AND activo = true RETURNING ${PUBLIC_FIELDS}`,
    [id]
  );
  return resultado.rows[0];
};

const contarAdministradoresActivos = async () => (await pool.query('SELECT COUNT(*)::int AS total FROM administradores WHERE activo = true')).rows[0].total;

const obtenerResumenPanel = async () => {
  const [cursos, alumnos, pagosPendientes, constanciasPendientes, ultimasInscripciones] = await Promise.all([
    pool.query('SELECT COUNT(*)::int AS total FROM cursos WHERE activo = true'),
    pool.query("SELECT COUNT(*)::int AS total FROM usuarios WHERE activo = true AND rol IN ('alumno', 'cliente')"),
    pool.query("SELECT COUNT(*)::int AS total FROM pagos WHERE estado = 'pendiente'"),
    pool.query("SELECT COUNT(*)::int AS total FROM constancias WHERE estado = 'pendiente'"),
    pool.query(`SELECT i.id_inscripcion, i.fecha_inscripcion, i.estado, i.monto_total, u.nombre AS usuario_nombre, u.apellido AS usuario_apellido, c.nombre AS curso_nombre
      FROM inscripciones i JOIN usuarios u ON u.id_usuario = i.id_usuario JOIN cursos c ON c.id_curso = i.id_curso ORDER BY i.fecha_inscripcion DESC LIMIT 6`),
  ]);
  return { metricas: { cursos: cursos.rows[0].total, alumnos: alumnos.rows[0].total, pagos_pendientes: pagosPendientes.rows[0].total, constancias_pendientes: constanciasPendientes.rows[0].total }, ultimas_inscripciones: ultimasInscripciones.rows };
};

const obtenerPagosPendientes = async () => (await pool.query(`
  SELECT p.id_pago, p.monto, p.metodo_pago, p.referencia, p.comprobante_url, p.fecha_pago, p.mp_status, p.mp_payment_id, i.id_inscripcion,
         c.nombre AS curso_nombre, u.nombre AS usuario_nombre, u.apellido AS usuario_apellido, u.folio
  FROM pagos p JOIN inscripciones i ON i.id_inscripcion = p.id_inscripcion
  JOIN usuarios u ON u.id_usuario = i.id_usuario JOIN cursos c ON c.id_curso = i.id_curso
  WHERE p.estado = 'pendiente' ORDER BY p.fecha_pago ASC
`)).rows;

const validarPago = async (idPago, estado) => {
  return require('./pago.model').actualizarEstadoPago(idPago, estado);
};

const cancelarInscripcionAdmin = async (idInscripcion) => {
  return require('./inscripcion.model').cancelarInscripcion(idInscripcion);
};

const obtenerReportesIniciales = async () => {
  const [generales, porCurso, porMes] = await Promise.all([
    // Una inscripción con varios pagos no debe contarse varias veces.
    pool.query(`SELECT COUNT(DISTINCT i.id_inscripcion)::int AS inscripciones_totales, COUNT(DISTINCT i.id_inscripcion) FILTER (WHERE i.estado <> 'cancelada')::int AS inscripciones_activas, COALESCE(SUM(p.monto) FILTER (WHERE p.estado = 'completado'), 0) AS ingresos_confirmados, COALESCE(SUM(p.monto) FILTER (WHERE p.estado = 'pendiente'), 0) AS ingresos_pendientes FROM inscripciones i LEFT JOIN pagos p ON p.id_inscripcion = i.id_inscripcion`),
    pool.query(`SELECT c.nombre, c.activo, COUNT(DISTINCT i.id_inscripcion)::int AS inscripciones, COALESCE(SUM(p.monto) FILTER (WHERE p.estado = 'completado'), 0) AS ingresos FROM cursos c LEFT JOIN inscripciones i ON i.id_curso = c.id_curso AND i.estado <> 'cancelada' LEFT JOIN pagos p ON p.id_inscripcion = i.id_inscripcion GROUP BY c.id_curso, c.nombre, c.activo HAVING c.activo = true OR COUNT(DISTINCT i.id_inscripcion) > 0 ORDER BY inscripciones DESC, c.nombre ASC`),
    pool.query(`SELECT TO_CHAR(m.mes, 'YYYY-MM') AS periodo, COUNT(i.id_inscripcion)::int AS inscripciones
      FROM generate_series(DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '5 months', DATE_TRUNC('month', CURRENT_DATE), INTERVAL '1 month') AS m(mes)
      LEFT JOIN inscripciones i ON i.fecha_inscripcion >= m.mes AND i.fecha_inscripcion < m.mes + INTERVAL '1 month' AND i.estado <> 'cancelada'
      GROUP BY m.mes ORDER BY m.mes ASC`),
  ]);
  return { generales: generales.rows[0], por_curso: porCurso.rows, por_mes: porMes.rows };
};

module.exports = { obtenerAdministradores, obtenerAdminPorEmail, obtenerAdminParaAcceso, obtenerHashPorId, actualizarPassword, obtenerAdminPorId, crearAdmin, desactivarAdmin, contarAdministradoresActivos, obtenerResumenPanel, obtenerPagosPendientes, validarPago, cancelarInscripcionAdmin, obtenerReportesIniciales };
