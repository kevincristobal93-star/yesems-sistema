const pool = require('../config/db');
const { withCourseLock } = require('./seguimiento.model');
const { httpError } = require('../utils/http-error');
const files = require('../services/aula-files.service');
const documentosSql = `COALESCE((SELECT json_agg(json_build_object('id_documento',d.id_documento,'titulo',d.titulo,'descripcion',d.descripcion,'bytes',d.bytes,'extension',regexp_replace(d.archivo_url, '^.*[.]', ''),'tipo_material',d.tipo_material,'principal_id',d.principal_id,'orden',d.orden,'posicion',d.posicion) ORDER BY d.posicion,d.orden,d.id_documento) FROM aula_documentos d WHERE d.id_modulo=m.id_modulo AND d.activo), '[]'::json)`;
const videosSql = `COALESCE((SELECT json_agg(json_build_object('id_video',v.id_video,'titulo',v.titulo,'descripcion',v.descripcion,'url',v.url,'principal_id',v.principal_id,'tipo_enlace',v.tipo_enlace,'youtube_id',v.youtube_id,'duracion_seg',v.duracion_seg,'posicion',v.posicion) ORDER BY v.posicion,v.id_video) FROM aula_videos v WHERE v.id_modulo=m.id_modulo AND v.activo), '[]'::json)`;
async function validarOrganizacion(client, idModulo, idDocumento, tipo, principal, extension) {
  if (tipo === 'pdf' && extension !== 'pdf') throw httpError(400, 'El material principal debe ser un archivo PDF.');
  if (tipo === 'imagen' && !['jpg', 'jpeg', 'png', 'webp'].includes(extension)) throw httpError(400, 'Selecciona una imagen JPG, PNG o WebP.');
  if (principal === null) return;
  if (principal === idDocumento || tipo === 'pdf') throw httpError(400, 'Un PDF principal no puede depender de otro material.');
  const { rows } = await client.query(`SELECT id_documento FROM aula_documentos
    WHERE id_documento=$1 AND id_modulo=$2 AND activo AND tipo_material='pdf' AND principal_id IS NULL`, [principal, idModulo]);
  if (!rows.length) throw httpError(400, 'Selecciona un PDF principal activo de este módulo.');
}

async function listarCursos() {
  return (await pool.query(`SELECT c.id_curso, c.nombre, c.activo,
    (SELECT count(*)::int FROM aula_modulos m WHERE m.id_curso=c.id_curso AND m.archivado_at IS NULL) AS modulos,
    (SELECT count(*)::int FROM aula_modulos m WHERE m.id_curso=c.id_curso AND m.archivado_at IS NULL AND m.publicado) AS publicados,
    (SELECT count(*)::int FROM aula_documentos d JOIN aula_modulos m ON m.id_modulo=d.id_modulo
      WHERE m.id_curso=c.id_curso AND m.archivado_at IS NULL AND d.activo) AS documentos,
    (SELECT count(*)::int FROM aula_videos v JOIN aula_modulos m ON m.id_modulo=v.id_modulo
      WHERE m.id_curso=c.id_curso AND m.archivado_at IS NULL AND v.activo) AS videos,
    ((SELECT count(*)::int FROM aula_documentos d JOIN aula_modulos m ON m.id_modulo=d.id_modulo
      WHERE m.id_curso=c.id_curso AND m.archivado_at IS NULL AND m.publicado AND d.activo)
     + (SELECT count(*)::int FROM aula_videos v JOIN aula_modulos m ON m.id_modulo=v.id_modulo
      WHERE m.id_curso=c.id_curso AND m.archivado_at IS NULL AND m.publicado AND v.activo)) AS materiales_publicados,
    EXISTS(SELECT 1 FROM aula_examenes e WHERE e.id_curso=c.id_curso AND e.id_modulo IS NULL AND e.publicado) AS examen_publicado
    FROM cursos c ORDER BY c.nombre, c.id_curso`)).rows;
}
async function obtenerCurso(idCurso, client = pool) {
  // Un snapshot evita combinar la revisión de un estado con los módulos de otro.
  const { rows } = await client.query(`SELECT c.id_curso, c.nombre, c.activo, c.aula_revision,
    COALESCE((SELECT json_agg(json_build_object('id_imagen',g.id_imagen,'titulo',g.titulo)
      ORDER BY g.id_imagen) FROM curso_imagenes_publicas g
      WHERE g.id_curso=c.id_curso AND g.activo), '[]'::json) AS imagenes_publicas,
    COALESCE((SELECT json_agg(json_build_object('id_modulo', m.id_modulo, 'titulo', m.titulo,
      'descripcion', m.descripcion, 'orden', m.orden, 'publicado', m.publicado, 'archivado_at',m.archivado_at,'documentos', ${documentosSql},'videos',${videosSql})
      ORDER BY m.orden, m.id_modulo) FROM aula_modulos m WHERE m.id_curso=c.id_curso), '[]'::json) AS modulos
    FROM cursos c WHERE c.id_curso=$1`, [idCurso]);
  if (!rows[0]) throw httpError(404, 'Curso no encontrado.');
  const { modulos, ...curso } = rows[0];
  return { curso, modulos };
}
async function modificar(idCurso, revision, callback) {
  return withCourseLock(idCurso, async (client, curso) => {
    if (!curso.activo) throw httpError(409, 'El curso está desactivado. Su aula se conserva en modo de consulta.');
    if (curso.aula_revision !== revision) throw httpError(409, 'El aula cambió en otra sesión. Actualiza y revisa los cambios antes de guardar.');
    await callback(client);
    await client.query('UPDATE cursos SET aula_revision=aula_revision+1 WHERE id_curso=$1', [idCurso]);
    return obtenerCurso(idCurso, client);
  });
}
async function crearModulo(idCurso, revision, datos, admin) {
  return modificar(idCurso, revision, async client => {
    const count = (await client.query('SELECT count(*)::int AS cantidad FROM aula_modulos WHERE id_curso=$1', [idCurso])).rows[0].cantidad;
    if (count >= 100) throw httpError(409, 'El curso admite hasta 100 módulos.');
    await client.query(`INSERT INTO aula_modulos (id_curso, titulo, descripcion, orden, creado_por, actualizado_por)
      VALUES ($1,$2,$3,$4,$5,$5)`, [idCurso, datos.titulo, datos.descripcion, count + 1, admin]);
  });
}
async function editarModulo(idCurso, idModulo, revision, datos, admin) {
  return modificar(idCurso, revision, async client => {
    const result = await client.query(`UPDATE aula_modulos SET titulo=$3, descripcion=$4,
      actualizado_por=$5, actualizado_at=now() WHERE id_curso=$1 AND id_modulo=$2 RETURNING id_modulo`,
    [idCurso, idModulo, datos.titulo, datos.descripcion, admin]);
    if (!result.rowCount) throw httpError(404, 'Módulo no encontrado en este curso.');
  });
}
async function publicarModulo(idCurso, idModulo, revision, publicado, admin) {
  return modificar(idCurso, revision, async client => {
    if (publicado) {
      const materials = await client.query(`SELECT ((SELECT count(*) FROM aula_documentos WHERE id_modulo=$1 AND activo)+
        (SELECT count(*) FROM aula_videos WHERE id_modulo=$1 AND activo))::int AS total`, [idModulo]);
      if (!materials.rows[0]?.total) throw httpError(409, 'Agrega al menos un recurso activo (documento o video) antes de publicar este módulo.');
    }
    const result = await client.query(`UPDATE aula_modulos SET publicado=$3, actualizado_por=$4, actualizado_at=now()
      WHERE id_curso=$1 AND id_modulo=$2 AND archivado_at IS NULL RETURNING id_modulo`, [idCurso, idModulo, publicado, admin]);
    if (!result.rowCount) throw httpError(404, 'Módulo no encontrado en este curso.');
  });
}
async function archivarModulo(idCurso, idModulo, revision, archivado, admin) {
  return modificar(idCurso, revision, async client => {
    const result = await client.query(`UPDATE aula_modulos SET archivado_at=CASE WHEN $3 THEN COALESCE(archivado_at,now()) ELSE NULL END,
      publicado=CASE WHEN $3 THEN false ELSE publicado END, actualizado_por=$4, actualizado_at=now()
      WHERE id_curso=$1 AND id_modulo=$2 RETURNING id_modulo`, [idCurso,idModulo,archivado,admin]);
    if (!result.rowCount) throw httpError(404, 'Módulo no encontrado en este curso.');
  });
}
async function eliminarModulo(idCurso, idModulo, revision, tituloConfirmado) {
  const archivos = [];
  const result = await modificar(idCurso, revision, async client => {
    const module = await client.query('SELECT titulo, archivado_at FROM aula_modulos WHERE id_curso=$1 AND id_modulo=$2 FOR UPDATE', [idCurso, idModulo]);
    if (!module.rowCount) throw httpError(404, 'Módulo no encontrado en este curso.');
    if (!module.rows[0].archivado_at) throw httpError(409, 'Archiva el módulo antes de eliminarlo definitivamente.');
    if (module.rows[0].titulo !== tituloConfirmado) throw httpError(400, 'El título de confirmación no coincide.');
    const intentos = await client.query(`SELECT 1 FROM aula_examen_intentos t JOIN aula_examenes e USING(id_examen) WHERE e.id_modulo=$1 LIMIT 1`, [idModulo]);
    if (intentos.rowCount) throw httpError(409, 'Este módulo tiene exámenes presentados por alumnos. Consérvalo archivado para no perder su historial.');
    const documents = await client.query('SELECT id_documento, archivo_url FROM aula_documentos WHERE id_modulo=$1', [idModulo]);
    const documentIds = documents.rows.map(row => row.id_documento);
    if (documentIds.length) {
      const external = await client.query('SELECT id_documento FROM aula_documentos WHERE id_modulo<>$1 AND reemplaza_id=ANY($2::integer[]) LIMIT 1', [idModulo, documentIds]);
      if (external.rowCount) throw httpError(409, 'Un documento de otro módulo conserva una referencia a este material.');
      archivos.push(...documents.rows.map(row => row.archivo_url));
    }
    await client.query('DELETE FROM aula_modulo_progreso WHERE id_modulo=$1', [idModulo]);
    await client.query('DELETE FROM aula_preguntas WHERE id_examen IN (SELECT id_examen FROM aula_examenes WHERE id_modulo=$1)', [idModulo]);
    await client.query('DELETE FROM aula_examenes WHERE id_modulo=$1', [idModulo]);
    await client.query('DELETE FROM aula_video_progreso WHERE id_video IN (SELECT id_video FROM aula_videos WHERE id_modulo=$1)', [idModulo]);
    await client.query('DELETE FROM aula_videos WHERE id_modulo=$1', [idModulo]);
    await client.query('UPDATE aula_documentos SET reemplaza_id=NULL WHERE id_modulo=$1', [idModulo]);
    await client.query('DELETE FROM aula_documentos WHERE id_modulo=$1', [idModulo]);
    await client.query('DELETE FROM aula_modulos WHERE id_curso=$1 AND id_modulo=$2', [idCurso, idModulo]);
    await client.query(`UPDATE aula_modulos m SET orden=positions.orden
      FROM (SELECT id_modulo, row_number() OVER (ORDER BY orden,id_modulo)::integer AS orden FROM aula_modulos WHERE id_curso=$1) positions
      WHERE m.id_modulo=positions.id_modulo`, [idCurso]);
  });
  for (const url of new Set(archivos)) {
    try { await files.descartar(url); } catch { console.error('No se pudo retirar un archivo del módulo eliminado del almacenamiento privado.'); }
  }
  return result;
}
async function ordenarModulos(idCurso, revision, ids, admin) {
  return modificar(idCurso, revision, async client => {
    const current = (await client.query('SELECT id_modulo FROM aula_modulos WHERE id_curso=$1', [idCurso])).rows;
    const existing = new Set(current.map(m => m.id_modulo));
    if (ids.length !== existing.size || ids.some(id => !existing.has(id))) {
      throw httpError(400, 'El orden debe incluir todos los módulos de este curso y ningún módulo ajeno.');
    }
    // La restricción diferida permite intercambios sin duplicados al terminar la transacción.
    await client.query(`UPDATE aula_modulos m SET orden=n.posicion::integer, actualizado_por=$3, actualizado_at=now()
      FROM unnest($2::integer[]) WITH ORDINALITY AS n(id_modulo, posicion)
      WHERE m.id_curso=$1 AND m.id_modulo=n.id_modulo`, [idCurso, ids, admin]);
  });
}
const SIGUIENTE_POSICION = `(SELECT COALESCE(MAX(p),0)+1 FROM (SELECT posicion AS p FROM aula_documentos WHERE id_modulo=$1 AND activo
  UNION ALL SELECT posicion FROM aula_videos WHERE id_modulo=$1 AND activo) n)`;
async function agregarDocumento(idCurso, idModulo, revision, titulo, descripcion, buffer, admin, extension = 'pdf', tipo = 'documento', principal = null) {
  let url;
  try {
    return await modificar(idCurso, revision, async client => {
      const module = await client.query('SELECT id_modulo FROM aula_modulos WHERE id_modulo=$1 AND id_curso=$2 AND archivado_at IS NULL', [idModulo, idCurso]);
      if (!module.rowCount) throw httpError(404, 'Módulo no encontrado.');
      const count = (await client.query('SELECT count(*)::int AS n FROM aula_documentos WHERE id_modulo=$1 AND activo', [idModulo])).rows[0].n;
      if (count >= 20) throw httpError(409, 'Cada módulo admite hasta 20 documentos activos.');
      await validarOrganizacion(client, idModulo, null, tipo, principal, extension);
      url = await files.guardar(buffer, extension);
      await client.query(`INSERT INTO aula_documentos(id_modulo,titulo,descripcion,archivo_url,bytes,creado_por,tipo_material,principal_id,orden,posicion)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,(SELECT COALESCE(MAX(orden),0)+1 FROM aula_documentos WHERE id_modulo=$1),${SIGUIENTE_POSICION})`,
      [idModulo,titulo,descripcion,url,buffer.length,admin,tipo,principal]);
    });
  } catch (error) {
    if (url) { try { await files.descartar(url); } catch { console.error('No se pudo limpiar un archivo huérfano del aula. Revisar almacenamiento.'); } }
    throw error;
  }
}
async function reemplazarDocumento(idCurso, idDocumento, revision, titulo, descripcion, buffer, admin, extension = 'pdf', tipo = 'documento', principal = null) {
  let url;
  try {
    return await modificar(idCurso, revision, async client => {
      const previous = await client.query(`SELECT d.id_documento,d.id_modulo,d.orden,d.posicion FROM aula_documentos d JOIN aula_modulos m USING(id_modulo)
        WHERE d.id_documento=$1 AND m.id_curso=$2 AND d.activo AND m.archivado_at IS NULL FOR UPDATE OF d`, [idDocumento,idCurso]);
      if (!previous.rowCount) throw httpError(404, 'Documento activo no encontrado en este curso.');
      const { id_modulo, orden, posicion } = previous.rows[0];
      await validarOrganizacion(client, id_modulo, idDocumento, tipo, principal, extension);
      const dependents = await client.query(`SELECT ((SELECT count(*) FROM aula_documentos WHERE principal_id=$1 AND activo) +
        (SELECT count(*) FROM aula_videos WHERE principal_id=$1 AND activo))::int AS total`, [idDocumento]);
      if (dependents.rows[0].total && (tipo !== 'pdf' || principal !== null)) throw httpError(409, 'Este PDF tiene apoyos. Mantenlo como PDF principal o reorganiza sus apoyos primero.');
      url = await files.guardar(buffer, extension);
      const result = await client.query(`INSERT INTO aula_documentos(id_modulo,titulo,descripcion,archivo_url,bytes,creado_por,reemplaza_id,tipo_material,principal_id,orden,posicion)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id_documento`, [id_modulo,titulo,descripcion,url,buffer.length,admin,idDocumento,tipo,principal,orden,posicion]);
      await client.query('UPDATE aula_preguntas SET id_documento=$2 WHERE id_documento=$1', [idDocumento,result.rows[0].id_documento]);
      await client.query('UPDATE aula_documentos SET principal_id=$2 WHERE principal_id=$1 AND activo', [idDocumento,result.rows[0].id_documento]);
      await client.query('UPDATE aula_videos SET principal_id=$2 WHERE principal_id=$1 AND activo', [idDocumento,result.rows[0].id_documento]);
      await client.query('UPDATE aula_documentos SET activo=false WHERE id_documento=$1', [idDocumento]);
    });
  } catch (error) {
    if (url) { try { await files.descartar(url); } catch { console.error('No se pudo limpiar un archivo huérfano del aula. Revisar almacenamiento.'); } }
    throw error;
  }
}
async function historialCurso(idCurso) {
  const { rows } = await pool.query(`SELECT d.id_documento,d.id_modulo,m.titulo AS modulo,d.titulo,d.bytes,d.activo,d.reemplaza_id,d.creado_at,a.nombre AS administrador,
    (SELECT r.id_documento FROM aula_documentos r WHERE r.reemplaza_id=d.id_documento LIMIT 1) AS reemplazado_por
    FROM aula_documentos d JOIN aula_modulos m USING(id_modulo) JOIN administradores a ON a.id_administrador=d.creado_por
    WHERE m.id_curso=$1 ORDER BY d.creado_at DESC,d.id_documento DESC`, [idCurso]);
  return rows;
}
async function organizarDocumento(idCurso, idDocumento, revision, datos) {
  return modificar(idCurso, revision, async client => {
    const { rows } = await client.query(`SELECT d.id_modulo,regexp_replace(d.archivo_url, '^.*[.]', '') AS extension
      FROM aula_documentos d JOIN aula_modulos m USING(id_modulo)
      WHERE d.id_documento=$1 AND m.id_curso=$2 AND d.activo AND m.archivado_at IS NULL FOR UPDATE OF d`, [idDocumento,idCurso]);
    if (!rows.length) throw httpError(404, 'Material activo no encontrado en este curso.');
    await validarOrganizacion(client, rows[0].id_modulo, idDocumento, datos.tipo, datos.principal, rows[0].extension);
    const dependents = await client.query(`SELECT ((SELECT count(*) FROM aula_documentos WHERE principal_id=$1 AND activo) +
      (SELECT count(*) FROM aula_videos WHERE principal_id=$1 AND activo))::int AS total`, [idDocumento]);
    if (dependents.rows[0].total && (datos.tipo !== 'pdf' || datos.principal !== null)) throw httpError(409, 'Este PDF tiene apoyos. Reorganiza sus apoyos antes de cambiarlo.');
    await client.query(`UPDATE aula_documentos SET titulo=$2,descripcion=$3,tipo_material=$4,principal_id=$5 WHERE id_documento=$1`,
      [idDocumento,datos.titulo,datos.descripcion,datos.tipo,datos.principal]);
  });
}
async function ordenarDocumentos(idCurso, idModulo, revision, ids) {
  return modificar(idCurso, revision, async client => {
    const { rows } = await client.query(`SELECT d.id_documento FROM aula_documentos d JOIN aula_modulos m USING(id_modulo)
      WHERE d.id_modulo=$1 AND m.id_curso=$2 AND d.activo AND m.archivado_at IS NULL`, [idModulo,idCurso]);
    const existing = new Set(rows.map(row => row.id_documento));
    if (ids.length !== existing.size || ids.some(id => !existing.has(id))) throw httpError(400, 'El orden debe incluir todos los materiales activos de este módulo.');
    // Los documentos se reacomodan dentro de las posiciones que ya ocupaban, sin mover los videos.
    await client.query(`WITH slots AS (SELECT posicion, row_number() OVER (ORDER BY posicion, orden, id_documento) AS n
        FROM aula_documentos WHERE id_modulo=$1 AND activo)
      UPDATE aula_documentos d SET orden=o.n::integer, posicion=s.posicion
      FROM unnest($2::integer[]) WITH ORDINALITY AS o(id_documento,n) JOIN slots s ON s.n=o.n
      WHERE d.id_modulo=$1 AND d.id_documento=o.id_documento`, [idModulo,ids]);
  });
}
async function validarPrincipalVideo(client, idModulo, principal) {
  if (principal === null) return;
  const { rows } = await client.query(`SELECT id_documento FROM aula_documentos
    WHERE id_documento=$1 AND id_modulo=$2 AND activo AND tipo_material='pdf' AND principal_id IS NULL`, [principal,idModulo]);
  if (!rows.length) throw httpError(400, 'Selecciona un PDF principal activo de este módulo.');
}
async function agregarVideo(idCurso, idModulo, revision, datos, admin) {
  return modificar(idCurso, revision, async client => {
    const module = await client.query('SELECT id_modulo FROM aula_modulos WHERE id_modulo=$1 AND id_curso=$2 AND archivado_at IS NULL', [idModulo,idCurso]);
    if (!module.rowCount) throw httpError(404, 'Módulo no encontrado.');
    const count = await client.query('SELECT count(*)::int AS total FROM aula_videos WHERE id_modulo=$1 AND activo', [idModulo]);
    if (count.rows[0].total >= 30) throw httpError(409, 'Cada módulo admite hasta 30 videos y presentaciones enlazadas.');
    await validarPrincipalVideo(client,idModulo,datos.principal);
    await client.query(`INSERT INTO aula_videos(id_modulo,principal_id,titulo,descripcion,url,creado_por,tipo_enlace,youtube_id,duracion_seg,posicion)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,${SIGUIENTE_POSICION})`, [idModulo,datos.principal,datos.titulo,datos.descripcion,datos.url,admin,datos.tipo_enlace,datos.youtube_id,datos.duracion_seg]);
  });
}
async function editarVideo(idCurso, idVideo, revision, datos) {
  return modificar(idCurso, revision, async client => {
    const { rows } = await client.query(`SELECT v.id_modulo FROM aula_videos v JOIN aula_modulos m USING(id_modulo)
      WHERE v.id_video=$1 AND m.id_curso=$2 AND v.activo AND m.archivado_at IS NULL FOR UPDATE OF v`, [idVideo,idCurso]);
    if (!rows.length) throw httpError(404, 'Video no encontrado en este curso.');
    await validarPrincipalVideo(client,rows[0].id_modulo,datos.principal);
    await client.query(`UPDATE aula_videos SET titulo=$2,descripcion=$3,url=$4,principal_id=$5,tipo_enlace=$6,youtube_id=$7,duracion_seg=$8 WHERE id_video=$1`,
      [idVideo,datos.titulo,datos.descripcion,datos.url,datos.principal,datos.tipo_enlace,datos.youtube_id,datos.duracion_seg]);
  });
}
async function retirarVideo(idCurso, idVideo, revision) {
  return modificar(idCurso, revision, async client => {
    const result = await client.query(`UPDATE aula_videos v SET activo=false FROM aula_modulos m
      WHERE v.id_video=$1 AND v.id_modulo=m.id_modulo AND m.id_curso=$2 AND v.activo RETURNING v.id_video`, [idVideo,idCurso]);
    if (!result.rowCount) throw httpError(404, 'Video no encontrado en este curso.');
  });
}
async function retirarDocumento(idCurso, idDocumento, revision, admin) {
  return modificar(idCurso, revision, async client => {
    const target = await client.query('SELECT d.id_modulo FROM aula_documentos d JOIN aula_modulos m USING(id_modulo) WHERE d.id_documento=$1 AND m.id_curso=$2 AND d.activo FOR UPDATE OF d', [idDocumento,idCurso]);
    if (!target.rowCount) throw httpError(404, 'Documento no encontrado.');
    const moduleId = target.rows[0].id_modulo;
    const activeCount = (await client.query('SELECT count(*)::int AS total FROM aula_documentos WHERE id_modulo=$1 AND activo', [moduleId])).rows[0].total;
    await client.query('UPDATE aula_documentos SET principal_id=NULL WHERE principal_id=$1 AND activo', [idDocumento]);
    await client.query('UPDATE aula_videos SET principal_id=NULL WHERE principal_id=$1 AND activo', [idDocumento]);
    await client.query('UPDATE aula_documentos SET activo=false WHERE id_documento=$1', [idDocumento]);
    if (activeCount === 1) await client.query('UPDATE aula_modulos SET publicado=false,actualizado_por=$2,actualizado_at=now() WHERE id_modulo=$1 AND publicado', [moduleId,admin]);
  });
}
async function documentoAdmin(idCurso, idDocumento) {
  const { rows } = await pool.query('SELECT d.* FROM aula_documentos d JOIN aula_modulos m USING(id_modulo) WHERE d.id_documento=$1 AND m.id_curso=$2 AND d.activo', [idDocumento,idCurso]);
  if (!rows[0]) throw httpError(404, 'Documento no encontrado.'); return rows[0];
}
// Numeración 1.1, 1.2… del módulo: videos, enlaces y documentos comparten una sola secuencia.
async function ordenarContenido(idCurso, idModulo, revision, items) {
  return modificar(idCurso, revision, async client => {
    const module = await client.query('SELECT 1 FROM aula_modulos WHERE id_modulo=$1 AND id_curso=$2 AND archivado_at IS NULL', [idModulo, idCurso]);
    if (!module.rowCount) throw httpError(404, 'Módulo no encontrado.');
    const { rows } = await client.query(`SELECT 'documento' AS tipo, id_documento AS id FROM aula_documentos WHERE id_modulo=$1 AND activo
      UNION ALL SELECT 'video', id_video FROM aula_videos WHERE id_modulo=$1 AND activo`, [idModulo]);
    const existing = new Set(rows.map(row => `${row.tipo}:${row.id}`));
    if (items.length !== existing.size || items.some(item => !existing.has(`${item.tipo}:${item.id}`))) {
      throw httpError(400, 'El orden debe incluir todo el contenido activo de este módulo.');
    }
    for (const [index, item] of items.entries()) {
      const table = item.tipo === 'video' ? 'aula_videos' : 'aula_documentos';
      const column = item.tipo === 'video' ? 'id_video' : 'id_documento';
      await client.query(`UPDATE ${table} SET posicion=$3 WHERE ${column}=$1 AND id_modulo=$2`, [item.id, idModulo, index + 1]);
    }
  });
}
module.exports = { listarCursos, obtenerCurso, crearModulo, editarModulo, publicarModulo, archivarModulo, eliminarModulo, ordenarModulos, agregarDocumento, reemplazarDocumento, organizarDocumento, ordenarDocumentos, ordenarContenido, agregarVideo, editarVideo, retirarVideo, historialCurso, retirarDocumento, documentoAdmin };
