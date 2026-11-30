const categoriaModel = require('../models/categoria.model');
const { sendInternalError } = require('../utils/http-error');

const listarCategorias = async (req, res) => {
  try {
    const categorias = await categoriaModel.obtenerCategorias();
    res.json({ ok: true, categorias });
  } catch (error) {
    sendInternalError(res, error, 'Error al listar categorías');
  }
};

const obtenerCategoria = async (req, res) => {
  try {
    const { id } = req.params;
    const categoria = await categoriaModel.obtenerCategoriaPorId(id);
    if (!categoria) {
      return res.status(404).json({ ok: false, mensaje: 'Categoría no encontrada' });
    }
    res.json({ ok: true, categoria });
  } catch (error) {
    sendInternalError(res, error, 'Error al obtener categoría');
  }
};

const crearCategoria = async (req, res) => {
  try {
    const { nombre, descripcion } = req.body;
    if (!nombre) {
      return res.status(400).json({ ok: false, mensaje: 'El nombre es obligatorio' });
    }
    const nueva = await categoriaModel.crearCategoria({ nombre, descripcion });
    res.status(201).json({ ok: true, categoria: nueva });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ ok: false, mensaje: 'Ya existe una categoría con ese nombre' });
    }
    sendInternalError(res, error, 'Error al crear categoría');
  }
};

const actualizarCategoria = async (req, res) => {
  try {
    const { id } = req.params;
    const { nombre, descripcion } = req.body;
    const existente = await categoriaModel.obtenerCategoriaPorId(id);
    if (!existente) {
      return res.status(404).json({ ok: false, mensaje: 'Categoría no encontrada' });
    }
    const actualizada = await categoriaModel.actualizarCategoria(id, { nombre, descripcion });
    res.json({ ok: true, categoria: actualizada });
  } catch (error) {
    sendInternalError(res, error, 'Error al actualizar categoría');
  }
};

const eliminarCategoria = async (req, res) => {
  try {
    const { id } = req.params;
    const existente = await categoriaModel.obtenerCategoriaPorId(id);
    if (!existente) {
      return res.status(404).json({ ok: false, mensaje: 'Categoría no encontrada' });
    }
    const desactivada = await categoriaModel.eliminarCategoria(id);
    res.json({ ok: true, mensaje: 'Categoría desactivada', categoria: desactivada });
  } catch (error) {
    sendInternalError(res, error, 'Error al desactivar categoría');
  }
};

module.exports = {
  listarCategorias,
  obtenerCategoria,
  crearCategoria,
  actualizarCategoria,
  eliminarCategoria,
};
