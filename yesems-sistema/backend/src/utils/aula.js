const { httpError, positiveId } = require('./http-error');

function revision(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value >= 2147483647) {
    throw httpError(400, 'Falta una revisión válida del aula. Actualiza antes de guardar.');
  }
  return value;
}
function modulo(body) {
  if (!body || typeof body.titulo !== 'string' || !body.titulo.trim() || body.titulo.trim().length > 150) {
    throw httpError(400, 'Escribe un título de entre 1 y 150 caracteres.');
  }
  if (body.descripcion !== undefined && (typeof body.descripcion !== 'string' || body.descripcion.trim().length > 2000)) {
    throw httpError(400, 'La descripción admite hasta 2000 caracteres.');
  }
  return { titulo: body.titulo.trim(), descripcion: (body.descripcion || '').trim() };
}
function documento(body) {
  if (!body || typeof body.titulo !== 'string' || !body.titulo.trim() || body.titulo.trim().length > 150) {
    throw httpError(400, 'Escribe un título para el documento de hasta 150 caracteres.');
  }
  if (body.descripcion !== undefined && (typeof body.descripcion !== 'string' || body.descripcion.trim().length > 1000)) {
    throw httpError(400, 'La descripción del documento admite hasta 1000 caracteres.');
  }
  const tipos = ['pdf', 'organizador', 'presentacion', 'ejercicio', 'imagen', 'documento'];
  const tipo = body.tipo_material || 'documento';
  if (!tipos.includes(tipo)) throw httpError(400, 'Selecciona un tipo de material válido.');
  const principal = body.principal_id === undefined || body.principal_id === '' || body.principal_id === null
    ? null : positiveId(Number(body.principal_id));
  return { titulo: body.titulo.trim(), descripcion: (body.descripcion || '').trim(), tipo, principal };
}
function orden(ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 100) throw httpError(400, 'Envía el orden completo de los módulos.');
  const normalized = ids.map(positiveId);
  if (new Set(normalized).size !== normalized.length) throw httpError(400, 'El orden contiene módulos repetidos.');
  return normalized;
}
function ordenDocumentos(ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 20) throw httpError(400, 'Envia el orden completo de los materiales.');
  const normalized = ids.map(positiveId);
  if (new Set(normalized).size !== normalized.length) throw httpError(400, 'Hay materiales repetidos.');
  return normalized;
}
const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'www.youtube-nocookie.com'];
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
function texto(value, max, mensaje, requerido = true) {
  if (value === undefined && !requerido) return '';
  if (typeof value !== 'string' || (requerido && !value.trim()) || value.trim().length > max) throw httpError(400, mensaje);
  return value.trim();
}
function urlSegura(value, mensaje) {
  if (typeof value !== 'string' || value.length > 1000) throw httpError(400, mensaje);
  let parsed;
  try { parsed = new URL(value.trim()); } catch { throw httpError(400, mensaje); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) throw httpError(400, mensaje);
  return parsed;
}
// Devuelve el identificador de 11 caracteres de un enlace de YouTube o null.
function youtubeId(parsed) {
  if (!YOUTUBE_HOSTS.includes(parsed.hostname)) return null;
  let id = null;
  if (parsed.hostname === 'youtu.be') id = parsed.pathname.split('/')[1];
  else if (parsed.pathname === '/watch') id = parsed.searchParams.get('v');
  else {
    const [, kind, value] = parsed.pathname.split('/');
    if (['embed', 'shorts', 'live'].includes(kind)) id = value;
  }
  return id && YOUTUBE_ID.test(id) ? id : null;
}
// Presentaciones publicadas: se guarda siempre la URL de inserción, nunca la de edición.
function presentacionEmbed(parsed) {
  const google = parsed.hostname === 'docs.google.com' && parsed.pathname.match(/^\/presentation\/d\/([A-Za-z0-9_-]{10,100})(?:\/|$)/);
  if (google) return `https://docs.google.com/presentation/d/${google[1]}/embed`;
  const canva = ['www.canva.com', 'canva.com'].includes(parsed.hostname) && parsed.pathname.match(/^\/design\/([A-Za-z0-9_-]{5,40})\/([A-Za-z0-9_-]{5,60})?/);
  if (canva) return `https://www.canva.com/design/${canva[1]}/${canva[2] ? canva[2] + '/' : ''}view?embed`;
  return null;
}
function video(body) {
  const titulo = texto(body?.titulo, 150, 'Escribe un título para el contenido de hasta 150 caracteres.');
  const descripcion = texto(body.descripcion, 1000, 'La descripción admite hasta 1000 caracteres.', false);
  const tipo = body.tipo_enlace ?? 'video';
  if (!['video', 'presentacion'].includes(tipo)) throw httpError(400, 'Selecciona si el enlace es un video o una presentación.');
  const principal = body.principal_id === undefined || body.principal_id === '' || body.principal_id === null ? null : positiveId(Number(body.principal_id));
  if (tipo === 'presentacion') {
    const url = presentacionEmbed(urlSegura(body.url, 'Pega el enlace de una presentación de Google Slides o Canva.'));
    if (!url) throw httpError(400, 'Pega el enlace de una presentación de Google Slides o Canva.');
    return { tipo_enlace: tipo, titulo, descripcion, url, youtube_id: null, duracion_seg: null, principal };
  }
  const parsed = urlSegura(body.url, 'Pega un enlace HTTPS de YouTube.');
  const id = youtubeId(parsed);
  if (!id) throw httpError(400, 'Pega un enlace HTTPS de YouTube (youtube.com/watch?v=… o youtu.be/…).');
  const duracion = Number(body.duracion_seg);
  if (!Number.isInteger(duracion) || duracion < 1 || duracion > 43200) throw httpError(400, 'No se pudo leer la duración del video. Revisa que sea público o insertable.');
  return { tipo_enlace: tipo, titulo, descripcion, url: `https://www.youtube.com/watch?v=${id}`, youtube_id: id, duracion_seg: duracion, principal };
}
function ordenContenido(items) {
  if (!Array.isArray(items) || !items.length || items.length > 60) throw httpError(400, 'Envía el orden completo del contenido del módulo.');
  const normalized = items.map(item => {
    if (!item || !['video', 'documento'].includes(item.tipo)) throw httpError(400, 'Cada elemento del orden debe ser un video o un documento.');
    return { tipo: item.tipo, id: positiveId(item.id) };
  });
  if (new Set(normalized.map(item => `${item.tipo}:${item.id}`)).size !== normalized.length) throw httpError(400, 'El orden contiene elementos repetidos.');
  return normalized;
}
function examenConfig(body, final = false) {
  const titulo = texto(body?.titulo, 150, 'Escribe un título de examen de hasta 150 caracteres.');
  const introduccion = texto(body.introduccion ?? '', 2000, 'La introducción admite hasta 2000 caracteres.', false);
  const porIntento = Number(body.preguntas_por_intento);
  const minimo = Number(body.minimo_aprobacion);
  if (!Number.isInteger(porIntento) || porIntento < 1 || porIntento > 50) throw httpError(400, 'Indica entre 1 y 50 preguntas por intento.');
  if (!Number.isInteger(minimo) || minimo < 1 || minimo > 100) throw httpError(400, 'Define una calificación mínima entre 1 y 100.');
  if (typeof body.publicado !== 'boolean') throw httpError(400, 'Indica si el examen está publicado.');
  return { titulo, introduccion, preguntas_por_intento: porIntento, minimo_aprobacion: minimo, publicado: body.publicado, final };
}
function pregunta(body) {
  const textoPregunta = texto(body?.pregunta, 1000, 'Escribe la pregunta (hasta 1000 caracteres).');
  const opciones = Array.isArray(body.opciones) ? body.opciones.map(value => typeof value === 'string' ? value.trim() : '') : [];
  const indice = Number(body.indice_correcto);
  if (opciones.length < 2 || opciones.length > 6 || opciones.some(option => !option || option.length > 300)
    || new Set(opciones.map(option => option.toLowerCase())).size !== opciones.length) {
    throw httpError(400, 'Cada pregunta necesita de 2 a 6 opciones distintas de hasta 300 caracteres.');
  }
  if (!Number.isInteger(indice) || indice < 0 || indice >= opciones.length) throw httpError(400, 'Marca cuál opción es la correcta.');
  let fuente = null;
  if (body.fuente !== undefined && body.fuente !== null) {
    if (!['video', 'documento'].includes(body.fuente?.tipo)) throw httpError(400, 'La fuente de la pregunta debe ser un video o un material del módulo.');
    fuente = { tipo: body.fuente.tipo, id: positiveId(body.fuente.id) };
  }
  return { pregunta: textoPregunta, opciones, indice_correcto: indice, fuente };
}
function preguntasLote(body) {
  if (!Array.isArray(body?.preguntas) || !body.preguntas.length || body.preguntas.length > 200) throw httpError(400, 'Importa entre 1 y 200 preguntas a la vez.');
  return body.preguntas.map((item, index) => {
    try { return pregunta(item); } catch (error) { throw httpError(400, `Pregunta ${index + 1}: ${error.message}`); }
  });
}
function respuestasIntento(body) {
  const values = body?.respuestas;
  if (!Array.isArray(values) || !values.length || values.length > 50 || values.some(value => !Number.isInteger(value) || value < 0 || value > 5)) {
    throw httpError(400, 'Responde todas las preguntas antes de enviar.');
  }
  return values;
}
function latido(body) {
  const segundos = Number(body?.segundos);
  if (!Number.isFinite(segundos) || segundos < 0 || segundos > 60) throw httpError(400, 'Avance de video inválido.');
  return Math.floor(segundos);
}
module.exports = { revision, modulo, documento, orden, ordenDocumentos, video, ordenContenido, examenConfig, pregunta, preguntasLote, respuestasIntento, latido, youtubeId };
