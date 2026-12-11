// Ruta de aprendizaje autogestiva: contenido numerado por módulo, avance real
// de videos, exámenes armados al azar desde un banco y bloqueo secuencial.
const crypto = require('crypto');
const pool = require('../config/db');
const { withCourseLock } = require('./seguimiento.model');
const { httpError } = require('../utils/http-error');

// El banco de un examen de módulo debe tener al menos el triple de las
// preguntas que se muestran por intento, para que los reintentos varíen.
const FACTOR_BANCO = 3;
// Un video cuenta como visto al reproducir este porcentaje de su duración.
const PORCENTAJE_VISTO = 0.9;
const INTRO_MODULO = 'Las preguntas de este examen se basan en los videos y el material de apoyo que revisaste en este módulo. Cuando inicies, el material quedará bloqueado hasta que envíes tus respuestas.';
const INTRO_FINAL = 'Este examen reúne preguntas de todos los módulos del curso. Cuando inicies, el material quedará bloqueado hasta que envíes tus respuestas. Al aprobarlo obtendrás tu constancia.';
const DEFAULT_MODULO = { titulo: 'Examen del módulo', introduccion: INTRO_MODULO, preguntas_por_intento: 10, minimo_aprobacion: 80, publicado: false };
const DEFAULT_FINAL = { titulo: 'Examen final del curso', introduccion: INTRO_FINAL, preguntas_por_intento: 20, minimo_aprobacion: 80, publicado: false };

const IMAGENES = ['jpg', 'jpeg', 'png', 'webp'];
function tipoDocumento(doc) {
  if (doc.tipo_material === 'presentacion') return 'presentacion';
  if (doc.tipo_material === 'organizador' || IMAGENES.includes(doc.extension)) return 'infografia';
  return 'pdf';
}
const esObligatorio = video => video.tipo_enlace === 'video' && Boolean(video.youtube_id) && Boolean(video.duracion_seg);
const segundosParaVisto = duracion => Math.ceil(duracion * PORCENTAJE_VISTO);

function barajar(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
// Prefiere preguntas que no salieron en el intento anterior; solo repite si el banco no alcanza.
function elegir(banco, cantidad, evitar) {
  const nuevas = barajar(banco.filter(q => !evitar.has(q.id_pregunta)));
  const repetidas = barajar(banco.filter(q => evitar.has(q.id_pregunta)));
  return [...nuevas, ...repetidas].slice(0, cantidad);
}
// Reparte el total entre módulos lo más parejo posible, respetando el tamaño de cada banco.
function repartir(total, tamanos) {
  const cuotas = tamanos.map(() => 0);
  let restante = Math.min(total, tamanos.reduce((sum, n) => sum + n, 0));
  while (restante > 0) {
    for (let i = 0; i < tamanos.length && restante > 0; i += 1) {
      if (cuotas[i] < tamanos[i]) { cuotas[i] += 1; restante -= 1; }
    }
  }
  return cuotas;
}

// Acciones del alumno: basta con serializar su propia inscripción, así los
// latidos de video de distintos alumnos no compiten por la fila del curso.
async function withInscripcion(idInscripcion, callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rowCount } = await client.query('SELECT 1 FROM inscripciones WHERE id_inscripcion=$1 FOR UPDATE', [idInscripcion]);
    if (!rowCount) throw httpError(404, 'Inscripción no encontrada.');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function acceso(client, idInscripcion, idUsuario) {
  const { rows } = await client.query(`SELECT i.id_inscripcion, i.monto_total, i.estado, c.id_curso, c.nombre,
      c.descripcion, c.duracion_horas, c.precio, cat.nombre AS categoria,
      (i.estado <> 'cancelada' AND c.activo AND NOT c.oferta_provisional AND
       COALESCE((SELECT SUM(p.monto) FROM pagos p WHERE p.id_inscripcion=i.id_inscripcion AND p.estado='completado'),0) >= i.monto_total) AS autorizado
    FROM inscripciones i JOIN cursos c ON c.id_curso=i.id_curso JOIN categorias cat ON cat.id_categoria=c.id_categoria
    WHERE i.id_inscripcion=$1 AND ($2::integer IS NULL OR i.id_usuario=$2)`, [idInscripcion, idUsuario]);
  if (!rows[0]) throw httpError(404, 'Inscripción no encontrada.');
  if (!rows[0].autorizado) throw httpError(403, 'El aula requiere un curso disponible, una inscripción no cancelada y el pago completo aprobado. Revisa tu inscripción en Mi panel.');
  return rows[0];
}

// Calcula todo el estado de la ruta de una inscripción. Es la única fuente de
// verdad para decidir qué puede abrir el alumno, tanto en lecturas como al
// registrar avance o iniciar un examen.
async function cargarRuta(client, idInscripcion, idUsuario) {
  const insc = await acceso(client, idInscripcion, idUsuario);
  const modulos = (await client.query(`SELECT id_modulo, titulo, descripcion FROM aula_modulos
    WHERE id_curso=$1 AND publicado AND archivado_at IS NULL ORDER BY orden, id_modulo`, [insc.id_curso])).rows;
  const ids = modulos.map(m => m.id_modulo);
  const [videos, documentos, examenes, intentos, constancia] = await Promise.all([
    client.query(`SELECT v.id_video, v.id_modulo, v.titulo, v.descripcion, v.url, v.tipo_enlace, v.youtube_id, v.duracion_seg, v.posicion,
        COALESCE(p.segundos_vistos,0) AS segundos_vistos, p.visto_at
      FROM aula_videos v LEFT JOIN aula_video_progreso p ON p.id_video=v.id_video AND p.id_inscripcion=$2
      WHERE v.id_modulo=ANY($1::integer[]) AND v.activo`, [ids, idInscripcion]),
    client.query(`SELECT id_documento, id_modulo, titulo, descripcion, tipo_material, bytes, posicion, orden,
        lower(regexp_replace(archivo_url, '^.*[.]', '')) AS extension
      FROM aula_documentos WHERE id_modulo=ANY($1::integer[]) AND activo`, [ids]),
    client.query(`SELECT e.id_examen, e.id_modulo, e.titulo, e.introduccion, e.preguntas_por_intento, e.minimo_aprobacion, e.publicado,
        (SELECT count(*)::int FROM aula_preguntas q WHERE q.id_examen=e.id_examen AND q.activa) AS banco
      FROM aula_examenes e WHERE e.id_curso=$1`, [insc.id_curso]),
    client.query(`SELECT id_intento, id_examen, numero, calificacion, aprobado, iniciado_at, enviado_at
      FROM aula_examen_intentos WHERE id_inscripcion=$1 ORDER BY numero`, [idInscripcion]),
    client.query(`SELECT id_constancia, folio FROM constancias WHERE id_inscripcion=$1 AND estado='autorizada' AND archivo_url IS NOT NULL`, [idInscripcion]),
  ]);
  const abierto = intentos.rows.find(t => !t.enviado_at) || null;
  const resumenExamen = (examen, numero) => {
    if (!examen) return null;
    const propios = intentos.rows.filter(t => t.id_examen === examen.id_examen && t.enviado_at);
    return {
      id_examen: examen.id_examen, numero, titulo: examen.titulo, introduccion: examen.introduccion,
      preguntas_por_intento: examen.preguntas_por_intento, minimo_aprobacion: examen.minimo_aprobacion,
      disponible: examen.publicado, aprobado: propios.some(t => t.aprobado), intentos: propios.length,
      mejor_calificacion: propios.length ? Math.max(...propios.map(t => t.calificacion)) : null,
      ultimo: propios.length ? { numero: propios.at(-1).numero, calificacion: propios.at(-1).calificacion, aprobado: propios.at(-1).aprobado } : null,
      en_curso: abierto?.id_examen === examen.id_examen,
    };
  };

  let anteriorAprobado = true;
  const fuentes = new Map();
  const salida = modulos.map((modulo, i) => {
    const n = i + 1;
    const items = [
      ...videos.rows.filter(v => v.id_modulo === modulo.id_modulo).map(v => ({ clase: 'video', orden: [v.posicion, 1, v.id_video], v })),
      ...documentos.rows.filter(d => d.id_modulo === modulo.id_modulo).map(d => ({ clase: 'documento', orden: [d.posicion, 0, d.orden, d.id_documento], d })),
    ].sort((a, b) => a.orden[0] - b.orden[0] || a.orden[1] - b.orden[1] || a.orden[2] - b.orden[2] || (a.orden[3] || 0) - (b.orden[3] || 0));
    const contenido = items.map((item, j) => {
      const numero = `${n}.${j + 1}.`;
      if (item.clase === 'video') {
        const v = item.v;
        const obligatorio = esObligatorio(v);
        const visto = obligatorio && v.segundos_vistos >= segundosParaVisto(v.duracion_seg);
        const entry = { numero, tipo: v.tipo_enlace === 'presentacion' ? 'presentacion_enlace' : 'video', id: v.id_video, titulo: v.titulo,
          descripcion: v.descripcion, obligatorio, visto, duracion_seg: v.duracion_seg,
          porcentaje: obligatorio ? Math.min(100, Math.floor(v.segundos_vistos * 100 / v.duracion_seg)) : null,
          youtube_id: v.youtube_id, url: v.tipo_enlace === 'presentacion' ? v.url : null };
        fuentes.set(`video:${v.id_video}`, { tipo: entry.tipo, id: v.id_video, numero, titulo: v.titulo, id_modulo: modulo.id_modulo });
        return entry;
      }
      const d = item.d;
      const tipo = tipoDocumento(d);
      fuentes.set(`documento:${d.id_documento}`, { tipo, id: d.id_documento, numero, titulo: d.titulo, id_modulo: modulo.id_modulo });
      return { numero, tipo, id: d.id_documento, titulo: d.titulo, descripcion: d.descripcion, obligatorio: false, extension: d.extension, bytes: d.bytes };
    });
    const examen = resumenExamen(examenes.rows.find(e => e.id_modulo === modulo.id_modulo), `${n}.${contenido.length + 1}.`);
    const bloqueado = !anteriorAprobado;
    const videosCompletos = contenido.every(c => !c.obligatorio || c.visto);
    if (examen) {
      examen.desbloqueado = !bloqueado && examen.disponible && videosCompletos && !examen.aprobado;
      examen.pendientes = contenido.filter(c => c.obligatorio && !c.visto).length;
    }
    const aprobado = Boolean(examen?.aprobado);
    anteriorAprobado = anteriorAprobado && aprobado;
    return { id_modulo: modulo.id_modulo, numero: n, titulo: modulo.titulo, descripcion: modulo.descripcion,
      estado: bloqueado ? 'bloqueado' : aprobado ? 'aprobado' : 'en_curso', completado: aprobado, contenido, examen };
  });
  const final = resumenExamen(examenes.rows.find(e => e.id_modulo === null), 'F');
  if (final) {
    const bancoTotal = salida.reduce((sum, m) => sum + (examenes.rows.find(e => e.id_modulo === m.id_modulo)?.banco || 0), 0);
    final.disponible = final.disponible && bancoTotal >= final.preguntas_por_intento;
    final.desbloqueado = salida.length > 0 && anteriorAprobado && final.disponible && !final.aprobado;
  }
  const completados = salida.filter(m => m.completado).length;
  return {
    insc, examenesRaw: examenes.rows, fuentes, abierto,
    vista: {
      curso: { id_curso: insc.id_curso, nombre: insc.nombre, descripcion: insc.descripcion, duracion_horas: insc.duracion_horas,
        precio: insc.precio, categoria: insc.categoria, total_inscripcion: insc.monto_total },
      id_inscripcion: insc.id_inscripcion,
      examen_en_curso: abierto ? { id_intento: Number(abierto.id_intento), id_examen: abierto.id_examen } : null,
      modulos: salida, examen_final: final, constancia: constancia.rows[0] || null,
      progreso: { completados, total: salida.length, porcentaje: salida.length ? Math.round(completados * 100 / salida.length) : 0 },
    },
  };
}

// Oculta enlaces y archivos de módulos bloqueados y de todo el curso mientras hay un examen abierto.
function vistaSegura(ruta) {
  const enExamen = Boolean(ruta.vista.examen_en_curso);
  const modulos = ruta.vista.modulos.map(m => ({
    ...m,
    contenido: m.contenido.map(c => (enExamen || m.estado === 'bloqueado') ? { ...c, youtube_id: null, url: null, disponible: false } : { ...c, disponible: true }),
  }));
  return { ...ruta.vista, modulos };
}

async function obtenerRuta(idInscripcion, idUsuario) {
  return vistaSegura(await cargarRuta(pool, idInscripcion, idUsuario));
}

function buscarContenido(ruta, tipo, id) {
  for (const modulo of ruta.vista.modulos) {
    const item = modulo.contenido.find(c => c.id === id && (tipo === 'video' ? ['video', 'presentacion_enlace'].includes(c.tipo) : !['video', 'presentacion_enlace'].includes(c.tipo)));
    if (item) return { modulo, item };
  }
  return null;
}
function exigirAccesoContenido(ruta, found) {
  if (!found) throw httpError(404, 'Contenido no disponible.');
  if (ruta.abierto) throw httpError(423, 'Tienes un examen en curso. El material se desbloquea al enviar tus respuestas.');
  if (found.modulo.estado === 'bloqueado') throw httpError(403, 'Aprueba el examen del módulo anterior para abrir este contenido.');
}

async function documentoAlumno(idInscripcion, idUsuario, idDocumento) {
  const ruta = await cargarRuta(pool, idInscripcion, idUsuario);
  exigirAccesoContenido(ruta, buscarContenido(ruta, 'documento', idDocumento));
  const { rows } = await pool.query('SELECT * FROM aula_documentos WHERE id_documento=$1 AND activo', [idDocumento]);
  if (!rows[0]) throw httpError(404, 'Contenido no disponible.');
  return rows[0];
}

// El crédito de cada latido se limita por el tiempo real transcurrido desde el
// anterior (hasta 2x por si el alumno acelera la reproducción), así que
// adelantar la barra o enviar latidos falsos no completa el video.
async function registrarAvanceVideo(idInscripcion, idUsuario, idVideo, segundos) {
  return withInscripcion(idInscripcion, async client => {
    const ruta = await cargarRuta(client, idInscripcion, idUsuario);
    const found = buscarContenido(ruta, 'video', idVideo);
    exigirAccesoContenido(ruta, found);
    if (!found.item.obligatorio) throw httpError(400, 'Este contenido no registra avance.');
    const duracion = found.item.duracion_seg;
    const { rows } = await client.query(`INSERT INTO aula_video_progreso(id_inscripcion,id_video,segundos_vistos,ultimo_latido_at)
      VALUES($1,$2,LEAST($3::integer,15,$4::integer),now())
      ON CONFLICT (id_inscripcion,id_video) DO UPDATE SET
        segundos_vistos=LEAST($4::integer, aula_video_progreso.segundos_vistos
          + LEAST($3::integer, FLOOR(EXTRACT(EPOCH FROM now()-aula_video_progreso.ultimo_latido_at)*2)::integer + 2)),
        ultimo_latido_at=now()
      RETURNING segundos_vistos`, [idInscripcion, idVideo, segundos, duracion]);
    const vistos = rows[0].segundos_vistos;
    const visto = vistos >= segundosParaVisto(duracion);
    if (visto) await client.query('UPDATE aula_video_progreso SET visto_at=COALESCE(visto_at,now()) WHERE id_inscripcion=$1 AND id_video=$2', [idInscripcion, idVideo]);
    return { id_video: idVideo, segundos_vistos: vistos, porcentaje: Math.min(100, Math.floor(vistos * 100 / duracion)), visto };
  });
}

function buscarExamen(ruta, idExamen) {
  const final = ruta.vista.examen_final;
  if (final?.id_examen === idExamen) return { examen: final, modulo: null };
  const modulo = ruta.vista.modulos.find(m => m.examen?.id_examen === idExamen);
  if (!modulo) throw httpError(404, 'Examen no disponible.');
  return { examen: modulo.examen, modulo };
}
function motivoBloqueo({ examen, modulo }) {
  if (examen.aprobado) return 'Ya aprobaste este examen.';
  if (!examen.disponible) return 'Este examen todavía está en preparación.';
  if (modulo?.estado === 'bloqueado') return 'Aprueba el examen del módulo anterior para continuar.';
  if (modulo && examen.pendientes) return `Termina de ver ${examen.pendientes === 1 ? 'el video pendiente' : `los ${examen.pendientes} videos pendientes`} de este módulo.`;
  if (!modulo) return 'Aprueba el examen de todos los módulos para abrir el examen final.';
  return null;
}

function recomendaciones(preguntas, respuestas, ruta) {
  const grupos = new Map();
  preguntas.forEach((q, i) => {
    if (respuestas[i] === q.correcta) return;
    const fuente = q.fuente ? ruta.fuentes.get(`${q.fuente.clase}:${q.fuente.id}`) : null;
    const modulo = ruta.vista.modulos.find(m => m.id_modulo === (fuente?.id_modulo ?? q.id_modulo));
    const key = fuente ? `${q.fuente.clase}:${q.fuente.id}` : `modulo:${q.id_modulo}`;
    const actual = grupos.get(key) || (fuente
      ? { tipo: fuente.tipo, id: fuente.id, numero: fuente.numero, titulo: fuente.titulo, modulo: modulo?.numero ?? null, fallos: 0 }
      : { tipo: 'modulo', id: q.id_modulo, numero: modulo ? `${modulo.numero}.` : null, titulo: modulo?.titulo || 'Módulo', modulo: modulo?.numero ?? null, fallos: 0 });
    actual.fallos += 1;
    grupos.set(key, actual);
  });
  return [...grupos.values()].sort((a, b) => b.fallos - a.fallos || String(a.numero).localeCompare(String(b.numero), 'es', { numeric: true }));
}

async function intentosPrevios(client, idInscripcion, idExamen) {
  return (await client.query(`SELECT id_intento, numero, preguntas, respuestas, calificacion, aprobado, enviado_at
    FROM aula_examen_intentos WHERE id_inscripcion=$1 AND id_examen=$2 AND enviado_at IS NOT NULL ORDER BY numero DESC`, [idInscripcion, idExamen])).rows;
}

async function obtenerExamen(idInscripcion, idUsuario, idExamen) {
  const ruta = await cargarRuta(pool, idInscripcion, idUsuario);
  const found = buscarExamen(ruta, idExamen);
  const previos = await intentosPrevios(pool, idInscripcion, idExamen);
  const ultimo = previos[0];
  return {
    examen: { ...found.examen, es_final: !found.modulo, modulo: found.modulo ? { numero: found.modulo.numero, titulo: found.modulo.titulo } : null,
      motivo_bloqueo: found.examen.desbloqueado || found.examen.en_curso ? null : motivoBloqueo(found) },
    historial: previos.map(t => ({ numero: t.numero, calificacion: t.calificacion, aprobado: t.aprobado, enviado_at: t.enviado_at })),
    recomendaciones: ultimo && !ultimo.aprobado ? recomendaciones(ultimo.preguntas, ultimo.respuestas, ruta) : [],
    constancia: ruta.vista.constancia,
  };
}

const preguntaPublica = (q, i) => ({ indice: i, pregunta: q.pregunta, opciones: q.opciones });
function intentoPublico(row, examen) {
  return { id_intento: Number(row.id_intento), id_examen: row.id_examen, numero: row.numero, iniciado_at: row.iniciado_at,
    titulo: examen.titulo, minimo_aprobacion: examen.minimo_aprobacion, preguntas: row.preguntas.map(preguntaPublica) };
}

async function iniciarIntento(idInscripcion, idUsuario, idExamen) {
  return withInscripcion(idInscripcion, async client => {
    const ruta = await cargarRuta(client, idInscripcion, idUsuario);
    const found = buscarExamen(ruta, idExamen);
    if (ruta.abierto) {
      if (ruta.abierto.id_examen !== idExamen) throw httpError(409, 'Ya tienes otro examen en curso. Termínalo antes de iniciar uno nuevo.');
      const open = (await client.query('SELECT * FROM aula_examen_intentos WHERE id_intento=$1', [ruta.abierto.id_intento])).rows[0];
      return intentoPublico(open, found.examen);
    }
    if (!found.examen.desbloqueado) throw httpError(409, motivoBloqueo(found) || 'Este examen no está disponible.');
    const previos = await intentosPrevios(client, idInscripcion, idExamen);
    const evitar = new Set((previos[0]?.preguntas || []).map(q => q.id_pregunta));
    const cantidad = found.examen.preguntas_por_intento;
    let elegidas;
    if (found.modulo) {
      const banco = (await client.query(`SELECT q.*, e.id_modulo FROM aula_preguntas q JOIN aula_examenes e USING(id_examen)
        WHERE q.id_examen=$1 AND q.activa`, [idExamen])).rows;
      elegidas = elegir(banco, cantidad, evitar);
    } else {
      const modulos = ruta.vista.modulos;
      const bancos = await Promise.all(modulos.map(async m => (await client.query(`SELECT q.*, e.id_modulo FROM aula_preguntas q JOIN aula_examenes e USING(id_examen)
        WHERE e.id_modulo=$1 AND q.activa`, [m.id_modulo])).rows));
      const cuotas = repartir(cantidad, bancos.map(b => b.length));
      elegidas = barajar(bancos.flatMap((banco, i) => elegir(banco, cuotas[i], evitar)));
    }
    if (elegidas.length < cantidad) throw httpError(409, 'Este examen todavía está en preparación.');
    const preguntas = elegidas.map(q => {
      const orden = barajar(q.opciones.map((_, i) => i));
      return {
        id_pregunta: q.id_pregunta, id_modulo: q.id_modulo, pregunta: q.pregunta,
        opciones: orden.map(i => q.opciones[i]), correcta: orden.indexOf(q.indice_correcto),
        fuente: q.id_video ? { clase: 'video', id: q.id_video } : q.id_documento ? { clase: 'documento', id: q.id_documento } : null,
      };
    });
    const numero = (previos[0]?.numero || 0) + 1;
    const row = (await client.query(`INSERT INTO aula_examen_intentos(id_inscripcion,id_examen,numero,preguntas)
      VALUES($1,$2,$3,$4::jsonb) RETURNING *`, [idInscripcion, idExamen, numero, JSON.stringify(preguntas)])).rows[0];
    return intentoPublico(row, found.examen);
  });
}

async function obtenerIntentoAbierto(idInscripcion, idUsuario) {
  const ruta = await cargarRuta(pool, idInscripcion, idUsuario);
  if (!ruta.abierto) return null;
  const row = (await pool.query('SELECT * FROM aula_examen_intentos WHERE id_intento=$1', [ruta.abierto.id_intento])).rows[0];
  return intentoPublico(row, buscarExamen(ruta, row.id_examen).examen);
}

async function enviarIntento(idInscripcion, idUsuario, idIntento, respuestas) {
  return withInscripcion(idInscripcion, async client => {
    const ruta = await cargarRuta(client, idInscripcion, idUsuario);
    const intento = (await client.query(`SELECT * FROM aula_examen_intentos WHERE id_intento=$1 AND id_inscripcion=$2 FOR UPDATE`,
      [idIntento, idInscripcion])).rows[0];
    if (!intento) throw httpError(404, 'Intento no encontrado.');
    if (intento.enviado_at) throw httpError(409, 'Este intento ya fue calificado.');
    const preguntas = intento.preguntas;
    if (respuestas.length !== preguntas.length || respuestas.some((r, i) => r >= preguntas[i].opciones.length)) {
      throw httpError(400, 'Responde todas las preguntas antes de enviar.');
    }
    const examen = ruta.examenesRaw.find(e => e.id_examen === intento.id_examen);
    const correctas = preguntas.reduce((n, q, i) => n + (respuestas[i] === q.correcta ? 1 : 0), 0);
    const calificacion = Math.round(correctas * 100 / preguntas.length);
    const aprobado = calificacion >= examen.minimo_aprobacion;
    const saved = (await client.query(`UPDATE aula_examen_intentos SET respuestas=$2::jsonb, correctas=$3, calificacion=$4, aprobado=$5, enviado_at=now()
      WHERE id_intento=$1 RETURNING numero, calificacion, aprobado, enviado_at`, [idIntento, JSON.stringify(respuestas), correctas, calificacion, aprobado])).rows[0];
    if (aprobado && examen.id_modulo) {
      // Se conserva el registro de módulo completado que usan los reportes del administrador.
      await client.query(`INSERT INTO aula_modulo_progreso(id_inscripcion,id_modulo,completado_at) VALUES($1,$2,now())
        ON CONFLICT(id_inscripcion,id_modulo) DO UPDATE SET completado_at=COALESCE(aula_modulo_progreso.completado_at,now()), actualizado_at=now()`,
      [idInscripcion, examen.id_modulo]);
    }
    if (aprobado && !examen.id_modulo) {
      await client.query("UPDATE inscripciones SET estado='completada' WHERE id_inscripcion=$1 AND estado<>'cancelada'", [idInscripcion]);
    }
    return {
      intento: { id_intento: Number(idIntento), id_examen: intento.id_examen, ...saved, correctas, total: preguntas.length,
        minimo_aprobacion: examen.minimo_aprobacion, es_final: !examen.id_modulo },
      recomendaciones: aprobado ? [] : recomendaciones(preguntas, respuestas, ruta),
    };
  });
}

// ---------------------------------------------------------------- Admin

async function moduloDelCurso(client, idCurso, idModulo) {
  const { rows } = await client.query('SELECT id_modulo, titulo FROM aula_modulos WHERE id_modulo=$1 AND id_curso=$2 AND archivado_at IS NULL', [idModulo, idCurso]);
  if (!rows[0]) throw httpError(404, 'Módulo no encontrado en este curso.');
  return rows[0];
}
async function examenDeModulo(client, idCurso, idModulo, crear = false) {
  const existing = (await client.query('SELECT * FROM aula_examenes WHERE id_modulo=$1', [idModulo])).rows[0];
  if (existing || !crear) return existing || null;
  const d = DEFAULT_MODULO;
  return (await client.query(`INSERT INTO aula_examenes(id_curso,id_modulo,titulo,introduccion,preguntas_por_intento,minimo_aprobacion,publicado)
    VALUES($1,$2,$3,$4,$5,$6,false) RETURNING *`, [idCurso, idModulo, d.titulo, d.introduccion, d.preguntas_por_intento, d.minimo_aprobacion])).rows[0];
}
async function bancoActivo(client, idExamen) {
  return (await client.query('SELECT count(*)::int AS n FROM aula_preguntas WHERE id_examen=$1 AND activa', [idExamen])).rows[0].n;
}
function exigirBanco(config, banco) {
  const minimo = config.preguntas_por_intento * FACTOR_BANCO;
  if (banco < minimo) throw httpError(409, `Para publicar, el banco necesita al menos ${minimo} preguntas (${FACTOR_BANCO} veces las ${config.preguntas_por_intento} de cada intento). Ahora tiene ${banco}.`);
}

async function listarEvaluaciones(idCurso) {
  const modulos = (await pool.query(`SELECT id_modulo, titulo, orden, publicado FROM aula_modulos
    WHERE id_curso=$1 AND archivado_at IS NULL ORDER BY orden, id_modulo`, [idCurso])).rows;
  const examenes = (await pool.query(`SELECT e.*, (SELECT count(*)::int FROM aula_preguntas q WHERE q.id_examen=e.id_examen AND q.activa) AS banco,
      (SELECT count(*)::int FROM aula_examen_intentos t WHERE t.id_examen=e.id_examen AND t.enviado_at IS NOT NULL) AS intentos
    FROM aula_examenes e WHERE e.id_curso=$1`, [idCurso])).rows;
  const cobertura = (await pool.query(`SELECT q.id_examen, q.id_video, q.id_documento, count(*)::int AS n
    FROM aula_preguntas q JOIN aula_examenes e USING(id_examen) WHERE e.id_curso=$1 AND q.activa
    GROUP BY q.id_examen, q.id_video, q.id_documento`, [idCurso])).rows;
  const resumen = (examen, defaults) => examen
    ? { id_examen: examen.id_examen, titulo: examen.titulo, introduccion: examen.introduccion, preguntas_por_intento: examen.preguntas_por_intento,
      minimo_aprobacion: examen.minimo_aprobacion, publicado: examen.publicado, banco: examen.banco, intentos: examen.intentos,
      banco_minimo: examen.id_modulo ? examen.preguntas_por_intento * FACTOR_BANCO : null }
    : { id_examen: null, ...defaults, banco: 0, intentos: 0, banco_minimo: defaults === DEFAULT_MODULO ? defaults.preguntas_por_intento * FACTOR_BANCO : null };
  const porModulo = modulos.map(m => {
    const examen = examenes.find(e => e.id_modulo === m.id_modulo);
    return { id_modulo: m.id_modulo, titulo: m.titulo, publicado: m.publicado, examen: resumen(examen, DEFAULT_MODULO),
      cobertura: examen ? cobertura.filter(c => c.id_examen === examen.id_examen).map(({ id_video, id_documento, n }) => ({ id_video, id_documento, n })) : [] };
  });
  const final = examenes.find(e => e.id_modulo === null);
  return { modulos: porModulo, examen_final: resumen(final, DEFAULT_FINAL),
    banco_total: porModulo.reduce((sum, m) => sum + m.examen.banco, 0) };
}

async function guardarExamenModulo(idCurso, idModulo, config) {
  return withCourseLock(idCurso, async (client, curso) => {
    if (!curso.activo) throw httpError(409, 'No se puede configurar el examen de un curso desactivado.');
    await moduloDelCurso(client, idCurso, idModulo);
    const examen = await examenDeModulo(client, idCurso, idModulo, true);
    if (config.publicado) exigirBanco(config, await bancoActivo(client, examen.id_examen));
    await client.query(`UPDATE aula_examenes SET titulo=$2, introduccion=$3, preguntas_por_intento=$4, minimo_aprobacion=$5, publicado=$6, actualizado_at=now()
      WHERE id_examen=$1`, [examen.id_examen, config.titulo, config.introduccion, config.preguntas_por_intento, config.minimo_aprobacion, config.publicado]);
  }).then(() => listarEvaluaciones(idCurso));
}

async function guardarExamenFinal(idCurso, config) {
  return withCourseLock(idCurso, async (client, curso) => {
    if (!curso.activo) throw httpError(409, 'No se puede configurar el examen de un curso desactivado.');
    if (config.publicado) {
      const faltantes = (await client.query(`SELECT m.titulo FROM aula_modulos m LEFT JOIN aula_examenes e ON e.id_modulo=m.id_modulo
        WHERE m.id_curso=$1 AND m.publicado AND m.archivado_at IS NULL AND (e.id_examen IS NULL OR NOT e.publicado) ORDER BY m.orden`, [idCurso])).rows;
      const publicados = (await client.query('SELECT count(*)::int AS n FROM aula_modulos WHERE id_curso=$1 AND publicado AND archivado_at IS NULL', [idCurso])).rows[0].n;
      if (!publicados) throw httpError(409, 'Publica al menos un módulo antes de publicar el examen final.');
      if (faltantes.length) throw httpError(409, `Publica primero el examen de: ${faltantes.map(f => f.titulo).join(', ')}.`);
      const total = (await client.query(`SELECT count(*)::int AS n FROM aula_preguntas q JOIN aula_examenes e USING(id_examen)
        JOIN aula_modulos m ON m.id_modulo=e.id_modulo WHERE e.id_curso=$1 AND q.activa AND m.publicado AND m.archivado_at IS NULL`, [idCurso])).rows[0].n;
      if (total < config.preguntas_por_intento) throw httpError(409, `Los bancos de los módulos suman ${total} preguntas; el examen final pide ${config.preguntas_por_intento}.`);
    }
    await client.query(`INSERT INTO aula_examenes(id_curso,id_modulo,titulo,introduccion,preguntas_por_intento,minimo_aprobacion,publicado)
      VALUES($1,NULL,$2,$3,$4,$5,$6)
      ON CONFLICT (id_curso) WHERE id_modulo IS NULL DO UPDATE SET titulo=EXCLUDED.titulo, introduccion=EXCLUDED.introduccion,
        preguntas_por_intento=EXCLUDED.preguntas_por_intento, minimo_aprobacion=EXCLUDED.minimo_aprobacion, publicado=EXCLUDED.publicado, actualizado_at=now()`,
    [idCurso, config.titulo, config.introduccion, config.preguntas_por_intento, config.minimo_aprobacion, config.publicado]);
  }).then(() => listarEvaluaciones(idCurso));
}

async function listarPreguntas(idCurso, idModulo) {
  await moduloDelCurso(pool, idCurso, idModulo);
  const examen = await examenDeModulo(pool, idCurso, idModulo);
  if (!examen) return [];
  return (await pool.query(`SELECT q.id_pregunta, q.pregunta, q.opciones, q.indice_correcto, q.actualizado_at,
      CASE WHEN q.id_video IS NOT NULL THEN json_build_object('tipo','video','id',q.id_video,'titulo',v.titulo)
           WHEN q.id_documento IS NOT NULL THEN json_build_object('tipo','documento','id',q.id_documento,'titulo',d.titulo) END AS fuente
    FROM aula_preguntas q LEFT JOIN aula_videos v ON v.id_video=q.id_video LEFT JOIN aula_documentos d ON d.id_documento=q.id_documento
    WHERE q.id_examen=$1 AND q.activa ORDER BY q.id_pregunta`, [examen.id_examen])).rows;
}

async function validarFuente(client, idModulo, fuente) {
  if (!fuente) return { id_video: null, id_documento: null };
  const table = fuente.tipo === 'video' ? 'aula_videos' : 'aula_documentos';
  const column = fuente.tipo === 'video' ? 'id_video' : 'id_documento';
  const { rowCount } = await client.query(`SELECT 1 FROM ${table} WHERE ${column}=$1 AND id_modulo=$2 AND activo`, [fuente.id, idModulo]);
  if (!rowCount) throw httpError(400, 'La fuente de la pregunta debe ser un contenido activo de este módulo.');
  return fuente.tipo === 'video' ? { id_video: fuente.id, id_documento: null } : { id_video: null, id_documento: fuente.id };
}

async function crearPreguntas(idCurso, idModulo, preguntas) {
  await withCourseLock(idCurso, async (client, curso) => {
    if (!curso.activo) throw httpError(409, 'No se puede editar el banco de un curso desactivado.');
    await moduloDelCurso(client, idCurso, idModulo);
    const examen = await examenDeModulo(client, idCurso, idModulo, true);
    if (await bancoActivo(client, examen.id_examen) + preguntas.length > 500) throw httpError(409, 'Cada banco admite hasta 500 preguntas.');
    for (const p of preguntas) {
      const fuente = await validarFuente(client, idModulo, p.fuente);
      await client.query(`INSERT INTO aula_preguntas(id_examen,id_video,id_documento,pregunta,opciones,indice_correcto)
        VALUES($1,$2,$3,$4,$5::jsonb,$6)`, [examen.id_examen, fuente.id_video, fuente.id_documento, p.pregunta, JSON.stringify(p.opciones), p.indice_correcto]);
    }
  });
  return listarPreguntas(idCurso, idModulo);
}

// Editar una pregunta no altera intentos anteriores: cada intento guarda su propia copia.
async function editarPregunta(idCurso, idModulo, idPregunta, p) {
  await withCourseLock(idCurso, async client => {
    await moduloDelCurso(client, idCurso, idModulo);
    const fuente = await validarFuente(client, idModulo, p.fuente);
    const result = await client.query(`UPDATE aula_preguntas q SET pregunta=$3, opciones=$4::jsonb, indice_correcto=$5, id_video=$6, id_documento=$7, actualizado_at=now()
      FROM aula_examenes e WHERE q.id_pregunta=$1 AND q.id_examen=e.id_examen AND e.id_modulo=$2 AND q.activa`,
    [idPregunta, idModulo, p.pregunta, JSON.stringify(p.opciones), p.indice_correcto, fuente.id_video, fuente.id_documento]);
    if (!result.rowCount) throw httpError(404, 'Pregunta no encontrada en este módulo.');
  });
  return listarPreguntas(idCurso, idModulo);
}

async function retirarPregunta(idCurso, idModulo, idPregunta) {
  await withCourseLock(idCurso, async client => {
    await moduloDelCurso(client, idCurso, idModulo);
    const examen = await examenDeModulo(client, idCurso, idModulo);
    if (!examen) throw httpError(404, 'Pregunta no encontrada en este módulo.');
    const result = await client.query('UPDATE aula_preguntas SET activa=false, actualizado_at=now() WHERE id_pregunta=$1 AND id_examen=$2 AND activa', [idPregunta, examen.id_examen]);
    if (!result.rowCount) throw httpError(404, 'Pregunta no encontrada en este módulo.');
    if (examen.publicado && await bancoActivo(client, examen.id_examen) < examen.preguntas_por_intento * FACTOR_BANCO) {
      throw httpError(409, `El examen está publicado y su banco no puede bajar de ${examen.preguntas_por_intento * FACTOR_BANCO} preguntas. Agrega otra antes de quitar esta o despublica el examen.`);
    }
  });
  return listarPreguntas(idCurso, idModulo);
}

module.exports = {
  FACTOR_BANCO, obtenerRuta, documentoAlumno, registrarAvanceVideo, obtenerExamen, iniciarIntento, obtenerIntentoAbierto, enviarIntento,
  listarEvaluaciones, guardarExamenModulo, guardarExamenFinal, listarPreguntas, crearPreguntas, editarPregunta, retirarPregunta,
  _internals: { elegir, repartir, barajar, segundosParaVisto },
};
