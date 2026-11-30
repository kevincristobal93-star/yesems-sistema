jest.mock('../src/models/curso.model', () => ({ obtenerCursos: jest.fn() }));

const { sendError, sendInternalError, INTERNAL_ERROR_MESSAGE } = require('../src/utils/http-error');
const cursoModel = require('../src/models/curso.model');
const { listarCursos } = require('../src/controllers/curso.controller');

function response() {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  res.headersSent = false;
  return res;
}

describe('respuestas de error HTTP', () => {
  afterEach(() => jest.restoreAllMocks());

  test('un controlador no devuelve detalles del driver en respuestas 500', async () => {
    const res = response();
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    cursoModel.obtenerCursos.mockRejectedValueOnce(Object.assign(
      new Error('password=secreto SELECT * FROM cursos'),
      { code: 'XX000' }
    ));

    await listarCursos({}, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ ok: false, error: INTERNAL_ERROR_MESSAGE });
    expect(JSON.stringify(res.json.mock.calls[0][0])).not.toContain('secreto');
    expect(log).toHaveBeenCalledWith('Error al listar cursos', 'XX000');
  });

  test('oculta detalles internos y conserva el campo de respuesta solicitado', () => {
    const res = response();
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const error = Object.assign(new Error('password=secreto SELECT * FROM usuarios'), { code: 'XX000' });

    sendInternalError(res, error, 'Error de prueba', 'mensaje');

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ ok: false, mensaje: INTERNAL_ERROR_MESSAGE });
    expect(log).toHaveBeenCalledWith('Error de prueba', 'XX000');
    expect(JSON.stringify(res.json.mock.calls[0][0])).not.toContain('secreto');
  });

  test('sendError mantiene mensajes de negocio 4xx', () => {
    const res = response();
    sendError(res, Object.assign(new Error('ID inválido'), { statusCode: 400 }));
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ ok: false, mensaje: 'ID inválido' });
  });

  test('sendError convierte errores no clasificados en una respuesta genérica', () => {
    const res = response();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    sendError(res, Object.assign(new Error('detalle SQL privado'), { code: 'XX000' }));
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ ok: false, mensaje: INTERNAL_ERROR_MESSAGE });
  });

  test('conserva estados de servicio 5xx al ocultar el detalle', () => {
    const res = response();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    sendInternalError(res, new Error('servicio no disponible'), 'Error de prueba', 'mensaje', {}, 503);
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({ ok: false, mensaje: INTERNAL_ERROR_MESSAGE });
  });
});
