const express = require('express');
const cors = require('cors');
const { createCorsOptions } = require('./config/cors-options');
const securityHeaders = require('./middlewares/security-headers.middleware');
const cursoRoutes = require('./routes/curso.routes');
const categoriaRoutes = require('./routes/categoria.routes');
const usuarioRoutes = require('./routes/usuario.routes');
const inscripcionRoutes = require('./routes/inscripcion.routes');
const horarioRoutes = require('./routes/horario.routes');
const pagoRoutes = require('./routes/pago.routes');
const constanciaRoutes = require('./routes/constancia.routes');
const administradorRoutes = require('./routes/administrador.routes');
const seguimientoRoutes = require('./routes/seguimiento.routes');

const app = express();

app.use(securityHeaders);
app.use(cors(createCorsOptions()));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, mensaje: 'API YES EMS funcionando' });
});

app.use('/api/cursos', cursoRoutes);
app.use('/api/categorias', categoriaRoutes);
app.use('/api/usuarios', usuarioRoutes);
app.use('/api/acceso', require('./routes/acceso.routes'));
app.use('/api/inscripciones', inscripcionRoutes);
app.use('/api/horarios', horarioRoutes);
app.use('/api/pagos', pagoRoutes);
app.use('/api/constancias', constanciaRoutes);
app.use('/api/administradores', administradorRoutes);
app.use('/api/seguimiento', seguimientoRoutes);
app.use('/api/aula', require('./routes/aula.routes'));

app.use((error, req, res, next) => {
  if (error instanceof require('multer').MulterError || error.message === 'El comprobante debe ser PDF, JPG o PNG.') {
    return res.status(400).json({ ok: false, mensaje: error.code === 'LIMIT_FILE_SIZE' ? 'El comprobante no puede superar 5 MB.' : error.message });
  }
  if (res.headersSent) return next(error);
  console.error('Error de API:', error);
  const status = error.statusCode || 500;
  res.status(status).json({ ok: false, mensaje: status >= 500 ? 'No fue posible completar la operación. Intenta nuevamente.' : error.message });
});

module.exports = app;
