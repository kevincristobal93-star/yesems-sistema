/* Constructor de cursos para administración: módulos numerados con videos,
   material de apoyo y examen con banco de preguntas (boceto aprobado). */
(() => {
  'use strict';
  const API = 'https://yesems-sistema-1.onrender.com/api/aula';
  const COURSE_API = 'https://yesems-sistema-1.onrender.com/api/cursos';
  const TOKEN_KEY = 'yesems_admin_token';
  const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp'];
  const $ = id => document.getElementById(id);
  const KIND = { video: 'Video', presentacion_enlace: 'Presentación (enlace)', presentacion: 'Presentación (PDF)', infografia: 'Infografía', pdf: 'Lectura PDF' };
  const NEW_TYPES = [
    { clase: 'video', title: 'Video de YouTube', desc: 'Pega el enlace. El alumno debe verlo completo para desbloquear el examen.', tag: 'OBLIGATORIO' },
    { clase: 'infografia', title: 'Infografía u organizador gráfico', desc: 'Sube una imagen o PDF: mapa mental, cuadro sinóptico, diagrama.', tag: 'APOYO' },
    { clase: 'presentacion', title: 'Presentación', desc: 'Sube un PDF o pega el enlace de Google Slides o Canva.', tag: 'APOYO' },
    { clase: 'pdf', title: 'Lectura en PDF', desc: 'Apuntes, guía o resumen del tema.', tag: 'APOYO' },
  ];
  const DOC_TYPE = { infografia: 'organizador', presentacion: 'presentacion', pdf: 'pdf' };

  let courses = [], state = null, ev = null, sel = null, busy = false, lastError = '';
  const bank = new Map();
  const openArchived = { value: false };

  // ---------------------------------------------------------------- DOM helpers
  function h(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs || {})) {
      if (value === null || value === undefined || value === false) continue;
      if (name === 'class') node.className = value;
      else if (name === 'text') node.textContent = value;
      else if (name.startsWith('on')) node.addEventListener(name.slice(2).toLowerCase(), value);
      else node.setAttribute(name, value === true ? '' : String(value));
    }
    for (const child of children.flat()) if (child !== null && child !== undefined && child !== false) node.append(child);
    return node;
  }
  const ICONS = {
    video: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M10 9l5 3-5 3z"/>',
    infografia: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
    presentacion: '<rect x="2" y="3" width="20" height="13" rx="2"/><path d="M12 16v5M8 21h8"/>',
    pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    exam: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>',
    flag: '<path d="M4 22V4l8 4 8-4v12l-8 4-8-4"/>',
    gallery: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 15l5-5 5 5 3-3 5 5"/>',
    archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/>',
  };
  function icon(name, size = 16) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
    svg.innerHTML = ICONS[name] || ICONS.pdf; // Plantillas fijas de esta página.
    return svg;
  }
  const field = (label, control, help) => h('label', { class: 'builder-field' }, h('span', { text: label }), control, help ? h('small', { text: help }) : null);
  const message = (text, error = false) => { $('feedback').textContent = text; $('feedback').classList.toggle('is-error', error); };
  const toast = (text, type = 'success') => window.UI?.toast ? UI.toast(text, type) : message(text, type === 'error');
  const parseClock = value => {
    const m = String(value || '').trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$|^(\d+)$/);
    if (!m) return null;
    if (m[4]) return Number(m[4]);
    return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  };
  const clock = seconds => { const s = Math.round(seconds || 0); const hh = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60), ss = s % 60; return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`; };
  function youtubeId(raw) {
    try {
      const url = new URL(String(raw).trim());
      if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'].includes(url.hostname)) return null;
      const parts = url.pathname.split('/').filter(Boolean);
      const id = url.hostname === 'youtu.be' ? parts[0] : ['embed', 'shorts', 'live'].includes(parts[0]) ? parts[1] : url.searchParams.get('v');
      return id && /^[\w-]{11}$/.test(id) ? id : null;
    } catch { return null; }
  }

  // ---------------------------------------------------------------- API
  async function request(path, method = 'GET', body, root = API) {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) { showLogin(); throw Error('Inicia sesión como administrador.'); }
    const multipart = body instanceof FormData;
    const response = await fetch(root + path, {
      method, cache: 'no-store', signal: AbortSignal.timeout(multipart ? 90000 : 30000),
      headers: { Authorization: `Bearer ${token}`, ...(body !== undefined && !multipart ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body: multipart ? body : JSON.stringify(body) } : {}),
    });
    const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null;
    if (response.status === 401) { localStorage.removeItem(TOKEN_KEY); showLogin(); }
    if (!response.ok) throw Error(data?.mensaje || 'No se pudo completar la acción. Intenta nuevamente.');
    return data;
  }
  function showLogin() { $('workspace').hidden = true; $('login').hidden = false; }
  const courseId = () => state.curso.id_curso;
  // Cada cambio de contenido envía la revisión vista para no pisar ediciones de otra sesión.
  async function mutate(path, method, body = {}, okText = 'Cambios guardados.') {
    if (busy) return false;
    setBusy(true); lastError = '';
    try {
      const payload = body instanceof FormData ? (body.append('revision', String(state.curso.aula_revision)), body) : { ...body, revision: state.curso.aula_revision };
      const data = await request(`/admin/cursos/${courseId()}${path}`, method, payload);
      state = { curso: data.curso, modulos: data.modulos };
      await loadEvaluations();
      rerender();
      toast(okText); return true;
    } catch (error) { lastError = error.message; toast(error.message, 'error'); return false; }
    finally { setBusy(false); }
  }
  async function examRequest(path, method, body, okText) {
    if (busy) return null;
    setBusy(true);
    try { const data = await request(`/admin/cursos/${courseId()}${path}`, method, body); if (okText) toast(okText); return data; }
    catch (error) { toast(error.message, 'error'); return null; }
    finally { setBusy(false); }
  }
  function setBusy(value) {
    busy = value;
    for (const control of document.querySelectorAll('#workspace button, #workspace input, #workspace select, #workspace textarea')) {
      if (value) { control.dataset.wasDisabled = String(control.disabled); control.disabled = true; }
      else if (control.dataset.wasDisabled !== undefined) { control.disabled = control.dataset.wasDisabled === 'true'; delete control.dataset.wasDisabled; }
    }
    $('panel').setAttribute('aria-busy', String(value));
  }
  async function loadEvaluations() { ev = await request(`/admin/cursos/${courseId()}/evaluaciones`); }
  async function loadBank(moduleId) { bank.set(moduleId, (await request(`/admin/cursos/${courseId()}/modulos/${moduleId}/preguntas`)).preguntas); }

  // ---------------------------------------------------------------- Modelo de vista
  const activeModules = () => state.modulos.filter(m => !m.archivado_at);
  const archivedModules = () => state.modulos.filter(m => m.archivado_at);
  const moduleById = id => state.modulos.find(m => m.id_modulo === id);
  const moduleNumber = mod => activeModules().indexOf(mod) + 1;
  const evFor = id => ev?.modulos.find(m => m.id_modulo === id);
  function docKind(doc) {
    if (doc.tipo_material === 'presentacion') return 'presentacion';
    if (doc.tipo_material === 'organizador' || IMAGE_EXT.includes(String(doc.extension).toLowerCase())) return 'infografia';
    return 'pdf';
  }
  // Videos, enlaces y documentos comparten una sola numeración (igual que el alumno).
  function contentOf(mod) {
    return [
      ...mod.videos.map(v => ({ clase: 'video', id: v.id_video, tipo: v.tipo_enlace === 'presentacion' ? 'presentacion_enlace' : 'video', titulo: v.titulo, posicion: v.posicion, sub: 1, raw: v })),
      ...mod.documentos.map(d => ({ clase: 'documento', id: d.id_documento, tipo: docKind(d), titulo: d.titulo, posicion: d.posicion, sub: 0, raw: d })),
    ].sort((a, b) => a.posicion - b.posicion || a.sub - b.sub || a.id - b.id);
  }
  function moduleStatus(mod) {
    const exam = evFor(mod.id_modulo)?.examen;
    if (!mod.publicado) return { text: 'Borrador', tone: 'warn' };
    if (!exam || exam.banco < exam.banco_minimo) return { text: `Banco ${exam?.banco || 0}/${exam?.banco_minimo || 30}`, tone: 'warn' };
    if (!exam.publicado) return { text: 'Examen sin publicar', tone: 'warn' };
    return { text: 'Listo', tone: 'ok' };
  }
  const isSel = (...keys) => sel && keys.every(([k, v]) => sel[k] === v);

  // ---------------------------------------------------------------- Árbol
  function renderTree() {
    const tree = $('tree');
    const parts = [h('span', { class: 'builder-tree-title', text: 'ESTRUCTURA DEL CURSO' })];
    activeModules().forEach((mod, i) => {
      const n = i + 1, status = moduleStatus(mod), items = contentOf(mod), exam = evFor(mod.id_modulo)?.examen;
      parts.push(h('div', { class: 'builder-module' },
        h('button', { type: 'button', class: `builder-module-head${isSel(['tipo', 'modulo'], ['id', mod.id_modulo]) ? ' is-current' : ''}`, onclick: () => select({ tipo: 'modulo', id: mod.id_modulo }) },
          h('strong', { text: `Módulo ${n}: ${mod.titulo}` }), h('span', { class: `builder-badge is-${status.tone}`, text: status.text })),
        items.map((item, j) => h('button', { type: 'button', class: `builder-node${isSel(['tipo', 'item'], ['clase', item.clase], ['id', item.id]) ? ' is-current' : ''}`, onclick: () => select({ tipo: 'item', moduleId: mod.id_modulo, clase: item.clase, id: item.id }) },
          icon(item.tipo === 'presentacion_enlace' ? 'presentacion' : item.tipo), h('span', {}, h('b', { text: `${n}.${j + 1}.` }), ` ${item.titulo}`),
          h('small', { text: item.tipo === 'video' ? clock(item.raw.duracion_seg) : 'Apoyo' }))),
        h('button', { type: 'button', class: `builder-node builder-node--exam${isSel(['tipo', 'examen'], ['moduleId', mod.id_modulo]) ? ' is-current' : ''}`, onclick: () => select({ tipo: 'examen', moduleId: mod.id_modulo }) },
          icon('exam'), h('span', {}, h('b', { text: `${n}.${items.length + 1}.` }), ' Examen del módulo'),
          h('small', { class: exam && exam.banco >= exam.banco_minimo ? '' : 'is-warn', text: `${exam?.banco || 0}/${exam?.banco_minimo || 30} preg.` })),
        h('button', { type: 'button', class: `builder-add${isSel(['tipo', 'agregar'], ['moduleId', mod.id_modulo]) ? ' is-current' : ''}`, disabled: !state.curso.activo, onclick: () => select({ tipo: 'agregar', moduleId: mod.id_modulo }) }, '+ Agregar contenido')));
    });
    parts.push(h('button', { type: 'button', class: `builder-add builder-add--module${isSel(['tipo', 'nuevo-modulo']) ? ' is-current' : ''}`, disabled: !state.curso.activo, onclick: () => select({ tipo: 'nuevo-modulo' }) }, '+ Agregar módulo'));
    const final = ev?.examen_final;
    parts.push(h('div', { class: 'builder-tree-foot' },
      h('button', { type: 'button', class: `builder-node builder-node--strong${isSel(['tipo', 'final']) ? ' is-current' : ''}`, onclick: () => select({ tipo: 'final' }) },
        icon('flag'), h('span', { text: 'Examen final del curso' }), h('small', { class: final?.publicado ? '' : 'is-warn', text: final?.publicado ? `${final.preguntas_por_intento} preg.` : 'Sin publicar' })),
      h('button', { type: 'button', class: `builder-node builder-node--strong${isSel(['tipo', 'galeria']) ? ' is-current' : ''}`, onclick: () => select({ tipo: 'galeria' }) },
        icon('gallery'), h('span', { text: 'Imágenes del catálogo' }), h('small', { text: String(state.curso.imagenes_publicas?.length || 0) }))));
    const archived = archivedModules();
    if (archived.length) {
      const details = h('details', { class: 'builder-archived', open: openArchived.value }, h('summary', { text: `Módulos archivados (${archived.length})` }),
        archived.map(mod => h('button', { type: 'button', class: `builder-node${isSel(['tipo', 'modulo'], ['id', mod.id_modulo]) ? ' is-current' : ''}`, onclick: () => select({ tipo: 'modulo', id: mod.id_modulo }) }, icon('archive'), h('span', { text: mod.titulo }))));
      details.addEventListener('toggle', () => { openArchived.value = details.open; });
      parts.push(details);
    }
    tree.replaceChildren(...parts);
  }
  function renderStatus() {
    const chip = $('course-status');
    if (!state) { chip.hidden = true; return; }
    const pending = activeModules().filter(m => moduleStatus(m).tone !== 'ok').length;
    const ready = activeModules().length > 0 && !pending && ev?.examen_final?.publicado;
    chip.hidden = false;
    chip.className = `builder-chip is-${!state.curso.activo ? 'off' : ready ? 'ok' : 'warn'}`;
    chip.textContent = !state.curso.activo ? 'Curso desactivado · solo consulta' : ready ? 'Listo para alumnos' : !activeModules().length ? 'Sin módulos' : pending ? `${pending} ${pending === 1 ? 'módulo pendiente' : 'módulos pendientes'}` : 'Falta publicar el examen final';
  }

  // ---------------------------------------------------------------- Panel
  function select(target) {
    sel = target;
    renderTree(); renderPanel();
    if (window.innerWidth < 960) $('panel').scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  function rerender() { renderStatus(); renderTree(); renderPanel(); }
  function panel(crumb, title, ...children) {
    $('panel').replaceChildren(h('div', { class: 'builder-panel-head' }, h('span', { class: 'builder-eyebrow', text: crumb }), h('h2', { text: title })), ...children);
  }
  function renderPanel() {
    if (!state) return;
    if (!sel) {
      const first = activeModules()[0];
      sel = first ? { tipo: 'modulo', id: first.id_modulo } : { tipo: 'nuevo-modulo' };
      renderTree();
    }
    const mod = sel.moduleId ? moduleById(sel.moduleId) : sel.id && sel.tipo === 'modulo' ? moduleById(sel.id) : null;
    switch (sel.tipo) {
      case 'modulo': return mod ? renderModule(mod) : select({ tipo: 'nuevo-modulo' });
      case 'nuevo-modulo': return renderModuleForm(null);
      case 'agregar': return mod ? renderAddPicker(mod) : select(null);
      case 'nuevo': return mod ? renderItemForm(mod, sel.clase, null) : select(null);
      case 'item': {
        const item = mod && contentOf(mod).find(c => c.clase === sel.clase && c.id === sel.id);
        return item ? renderItemForm(mod, item.tipo === 'presentacion_enlace' ? 'presentacion' : item.tipo === 'presentacion' ? 'presentacion' : item.tipo, item) : select(mod ? { tipo: 'modulo', id: mod.id_modulo } : null);
      }
      case 'examen': return mod ? renderExam(mod) : select(null);
      case 'final': return renderFinal();
      case 'galeria': return renderGallery();
      default: return undefined;
    }
  }

  // ----- Módulo
  function renderModuleForm(mod) {
    const title = h('input', { maxlength: 150, required: true, placeholder: 'Ej. Fundamentos de redes' }); title.value = mod?.titulo || '';
    const desc = h('textarea', { maxlength: 2000, rows: 3, placeholder: '¿Qué aprenderán en este módulo?' }); desc.value = mod?.descripcion || '';
    const form = h('form', { class: 'builder-form', onsubmit: async event => {
      event.preventDefault();
      const ok = await mutate(mod ? `/modulos/${mod.id_modulo}` : '/modulos', mod ? 'PUT' : 'POST', { titulo: title.value, descripcion: desc.value }, mod ? 'Módulo actualizado.' : 'Módulo creado como borrador.');
      if (ok) { const created = mod || activeModules().at(-1); select({ tipo: 'modulo', id: created.id_modulo }); }
    } }, field('Título del módulo', title), field('Descripción (opcional)', desc),
    h('div', { class: 'builder-actions' }, h('button', { type: 'submit', class: 'builder-button', disabled: !state.curso.activo }, mod ? 'Guardar cambios' : 'Crear módulo')));
    if (!mod) panel('NUEVO MÓDULO', 'Agregar módulo', h('p', { class: 'builder-hint', text: 'Se guarda como borrador. Después agrega sus videos, material de apoyo y el banco de preguntas de su examen.' }), form);
    return form;
  }
  function renderModule(mod) {
    const archived = Boolean(mod.archivado_at);
    const n = moduleNumber(mod), items = contentOf(mod), exam = evFor(mod.id_modulo)?.examen;
    const order = [...state.modulos].sort((a, b) => a.orden - b.orden);
    const pos = order.indexOf(mod);
    const move = delta => { const ids = order.map(m => m.id_modulo); [ids[pos], ids[pos + delta]] = [ids[pos + delta], ids[pos]]; mutate('/orden', 'PUT', { modulos: ids }, 'Orden de módulos actualizado.'); };
    const checklist = h('ul', { class: 'builder-checklist' },
      h('li', { class: items.some(i => i.tipo === 'video') ? 'is-ok' : 'is-warn', text: `${items.filter(i => i.tipo === 'video').length} videos obligatorios · ${items.filter(i => i.tipo !== 'video').length} materiales de apoyo` }),
      h('li', { class: exam && exam.banco >= exam.banco_minimo ? 'is-ok' : 'is-warn', text: `Banco de preguntas: ${exam?.banco || 0} de ${exam?.banco_minimo || 30} mínimas` }),
      h('li', { class: exam?.publicado ? 'is-ok' : 'is-warn', text: exam?.publicado ? 'Examen publicado' : 'Examen sin publicar' }),
      h('li', { class: mod.publicado ? 'is-ok' : 'is-warn', text: mod.publicado ? 'Módulo visible para alumnos' : 'Módulo en borrador (no lo ven los alumnos)' }));
    const actions = h('div', { class: 'builder-actions' });
    if (!archived) {
      actions.append(
        h('button', { type: 'button', class: mod.publicado ? 'builder-button builder-button--ghost' : 'builder-button builder-button--accent', disabled: !state.curso.activo, onclick: () => mutate(`/modulos/${mod.id_modulo}/publicacion`, 'PATCH', { publicado: !mod.publicado }, mod.publicado ? 'Módulo oculto para alumnos.' : 'Módulo publicado.') }, mod.publicado ? 'Ocultar a alumnos' : 'Publicar módulo'),
        h('button', { type: 'button', class: 'builder-button builder-button--ghost', disabled: pos <= 0 || !state.curso.activo, onclick: () => move(-1) }, '↑ Subir'),
        h('button', { type: 'button', class: 'builder-button builder-button--ghost', disabled: pos >= order.length - 1 || !state.curso.activo, onclick: () => move(1) }, '↓ Bajar'),
        h('button', { type: 'button', class: 'builder-button builder-button--danger', disabled: !state.curso.activo, onclick: async () => {
          if (await UI.confirm({ title: `¿Archivar «${mod.titulo}»?`, message: 'Dejará de mostrarse a los alumnos. Podrás restaurarlo después.', confirmText: 'Archivar', danger: true })) {
            if (await mutate(`/modulos/${mod.id_modulo}/archivo`, 'PATCH', { archivado: true }, 'Módulo archivado.')) select(null);
          }
        } }, 'Archivar'));
    } else {
      actions.append(
        h('button', { type: 'button', class: 'builder-button', disabled: !state.curso.activo, onclick: () => mutate(`/modulos/${mod.id_modulo}/archivo`, 'PATCH', { archivado: false }, 'Módulo restaurado como borrador.').then(ok => ok && renderPanel()) }, 'Restaurar'),
        h('button', { type: 'button', class: 'builder-button builder-button--danger', disabled: !state.curso.activo, onclick: async () => {
          const confirmed = await UI.confirm({ title: 'Eliminar definitivamente', message: `Se borrarán el módulo, sus archivos y su banco de preguntas. Escribe «${mod.titulo}» para confirmar.`, confirmText: 'Eliminar', danger: true, requireText: mod.titulo });
          if (confirmed && await mutate(`/modulos/${mod.id_modulo}`, 'DELETE', { titulo_confirmado: mod.titulo }, 'Módulo eliminado.')) select(null);
        } }, 'Eliminar definitivamente'));
    }
    const form = renderModuleForm(mod);
    panel(archived ? 'MÓDULO ARCHIVADO' : `MÓDULO ${n}`, mod.titulo, archived ? null : checklist, form, actions,
      archived ? null : h('div', { class: 'builder-actions' },
        h('button', { type: 'button', class: 'builder-button builder-button--ghost', onclick: () => select({ tipo: 'agregar', moduleId: mod.id_modulo }) }, '+ Agregar contenido'),
        h('button', { type: 'button', class: 'builder-button builder-button--ghost', onclick: () => select({ tipo: 'examen', moduleId: mod.id_modulo }) }, 'Configurar examen')));
  }

  // ----- Contenido
  function renderAddPicker(mod) {
    panel(`MÓDULO ${moduleNumber(mod)} · ${mod.titulo.toUpperCase()}`, 'Agregar contenido',
      h('p', { class: 'builder-hint', text: 'Los videos son obligatorios: el alumno debe verlos para desbloquear el examen. Lo demás es material de apoyo y se bloquea mientras presenta el examen.' }),
      h('div', { class: 'builder-cards' }, NEW_TYPES.map(type => h('button', { type: 'button', class: 'builder-card', disabled: !state.curso.activo, onclick: () => select({ tipo: 'nuevo', moduleId: mod.id_modulo, clase: type.clase }) },
        h('span', { class: 'builder-card-icon' }, icon(type.clase, 22)), h('strong', { text: type.title }), h('span', { text: type.desc }),
        h('small', { class: type.tag === 'OBLIGATORIO' ? 'is-ok' : '', text: type.tag })))));
  }
  function itemPosition(mod, item) {
    const items = contentOf(mod);
    const index = items.findIndex(c => c.clase === item.clase && c.id === item.id);
    const move = delta => {
      const list = items.map(c => ({ tipo: c.clase, id: c.id }));
      [list[index], list[index + delta]] = [list[index + delta], list[index]];
      mutate(`/modulos/${mod.id_modulo}/orden-contenido`, 'PUT', { contenido: list }, 'Orden actualizado.');
    };
    return h('div', { class: 'builder-actions' },
      h('button', { type: 'button', class: 'builder-button builder-button--ghost', disabled: index <= 0 || !state.curso.activo, onclick: () => move(-1) }, '↑ Subir'),
      h('button', { type: 'button', class: 'builder-button builder-button--ghost', disabled: index >= items.length - 1 || !state.curso.activo, onclick: () => move(1) }, '↓ Bajar'),
      h('button', { type: 'button', class: 'builder-button builder-button--danger', disabled: !state.curso.activo, onclick: async () => {
        if (!await UI.confirm({ title: `¿Quitar «${item.titulo}» del módulo?`, message: 'Los alumnos dejarán de verlo. Las preguntas ligadas a este contenido se conservan sin fuente.', confirmText: 'Quitar', danger: true })) return;
        if (await mutate(item.clase === 'video' ? `/videos/${item.id}` : `/documentos/${item.id}`, 'DELETE', {}, 'Contenido retirado.')) select({ tipo: 'modulo', id: mod.id_modulo });
      } }, 'Quitar del módulo'));
  }
  function renderItemForm(mod, clase, item) {
    const n = moduleNumber(mod);
    const number = item ? `${n}.${contentOf(mod).findIndex(c => c.clase === item.clase && c.id === item.id) + 1}.` : null;
    const crumb = `MÓDULO ${n} · ${(KIND[item?.tipo] || NEW_TYPES.find(t => t.clase === clase)?.title || '').toUpperCase()}`;
    const heading = item ? `${number} ${item.titulo}` : `Nuevo: ${NEW_TYPES.find(t => t.clase === clase).title}`;
    let body;
    if (clase === 'video') body = videoForm(mod, item);
    else if (clase === 'presentacion') body = presentationForm(mod, item);
    else body = documentForm(mod, clase, item);
    panel(crumb, heading, body, item ? itemPosition(mod, item) : null);
  }

  // Lee la duración real del video con el reproductor oficial (oculto y sin sonido).
  let ytPromise = null;
  function loadYouTube() {
    if (window.YT?.Player) return Promise.resolve(window.YT);
    if (ytPromise) return ytPromise;
    ytPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { ytPromise = null; reject(Error('timeout')); }, 12000);
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { clearTimeout(timer); previous?.(); resolve(window.YT); };
      const script = h('script', { src: 'https://www.youtube.com/iframe_api', async: true });
      script.onerror = () => { clearTimeout(timer); ytPromise = null; script.remove(); reject(Error('network')); };
      document.head.append(script);
    });
    return ytPromise;
  }
  function detectVideo(id) {
    return loadYouTube().then(YT => new Promise(resolve => {
      const host = h('div', { class: 'builder-yt-probe', 'aria-hidden': 'true' }, h('div'));
      document.body.append(host);
      let done = false, player;
      const finish = data => { if (done) return; done = true; try { player.destroy(); } catch { /* sin reproductor */ } host.remove(); resolve(data); };
      const read = () => { const duration = Math.round(player.getDuration?.() || 0); if (duration > 0) finish({ duration, title: player.getVideoData?.().title || '' }); return duration > 0; };
      setTimeout(() => finish(null), 10000);
      player = new YT.Player(host.firstElementChild, { videoId: id, width: 200, height: 120, playerVars: { autoplay: 0, controls: 0 },
        events: {
          onReady: () => { if (!read()) { player.mute(); player.playVideo(); const poll = setInterval(() => { if (done || read()) { clearInterval(poll); try { player.pauseVideo(); } catch { /* cerrado */ } } }, 300); } },
          onError: () => finish(null),
        } });
    })).catch(() => null);
  }
  function videoForm(mod, item) {
    const v = item?.raw;
    const title = h('input', { maxlength: 150, required: true, placeholder: 'Ej. ¿Qué es una red?' }); title.value = v?.titulo || '';
    const url = h('input', { type: 'url', required: true, placeholder: 'https://www.youtube.com/watch?v=…' }); url.value = v?.url || '';
    const duration = h('input', { inputmode: 'numeric', placeholder: 'mm:ss', class: 'builder-input-short' }); duration.value = v?.duracion_seg ? clock(v.duracion_seg) : '';
    const desc = h('textarea', { maxlength: 1000, rows: 3 }); desc.value = v?.descripcion || '';
    const preview = h('div', { class: 'builder-video-preview' });
    const status = h('small', { class: 'builder-status' });
    let lastId = null;
    const showPreview = async () => {
      const id = youtubeId(url.value);
      if (!id) { preview.replaceChildren(h('span', { text: url.value ? 'Enlace de YouTube no reconocido.' : 'La vista previa aparecerá al pegar el enlace.' })); lastId = null; return; }
      preview.replaceChildren(h('img', { src: `https://img.youtube.com/vi/${id}/hqdefault.jpg`, alt: 'Miniatura del video', loading: 'lazy' }), h('span', { class: 'builder-video-time', text: duration.value || '…' }));
      if (id === lastId) return;
      lastId = id; status.textContent = 'Leyendo la duración del video…';
      const info = await detectVideo(id);
      if (lastId !== id) return;
      if (info) {
        duration.value = clock(info.duration); preview.querySelector('.builder-video-time').textContent = duration.value;
        if (!title.value.trim() && info.title) title.value = info.title.slice(0, 150);
        status.textContent = 'Duración detectada automáticamente.';
      } else status.textContent = 'No se pudo leer la duración. Escríbela a mano (mm:ss) tal como aparece en YouTube.';
    };
    url.addEventListener('change', showPreview); url.addEventListener('paste', () => setTimeout(showPreview, 0));
    showPreview();
    return h('form', { class: 'builder-form builder-form--split', onsubmit: async event => {
      event.preventDefault();
      const seconds = parseClock(duration.value);
      if (!seconds) { status.textContent = 'Indica la duración del video (mm:ss).'; duration.focus(); return; }
      const body = { tipo_enlace: 'video', titulo: title.value, url: url.value, duracion_seg: seconds, descripcion: desc.value };
      const ok = await mutate(item ? `/videos/${item.id}` : `/modulos/${mod.id_modulo}/videos`, item ? 'PUT' : 'POST', body, item ? 'Video actualizado.' : 'Video agregado al módulo.');
      if (ok && !item) { const added = contentOf(moduleById(mod.id_modulo)).filter(c => c.clase === 'video').sort((a, b) => b.id - a.id)[0]; select({ tipo: 'item', moduleId: mod.id_modulo, clase: 'video', id: added.id }); }
    } },
    h('div', { class: 'builder-form-col' }, field('Título del video', title), field('Enlace de YouTube', url, 'Acepta youtube.com/watch?v=…, youtu.be/… y shorts. El video debe ser público o «no listado».'),
      field('Duración', duration, 'Se detecta sola al pegar el enlace.'), field('Descripción breve (opcional)', desc),
      h('p', { class: 'builder-note is-ok', text: 'Obligatorio. Cuenta como visto al reproducir el 90 %. Adelantar el video no suma tiempo.' }),
      h('div', { class: 'builder-actions' }, h('button', { type: 'submit', class: 'builder-button', disabled: !state.curso.activo }, item ? 'Guardar cambios' : 'Agregar video')), status),
    h('div', { class: 'builder-form-col' }, preview));
  }
  function presentationForm(mod, item) {
    const isLink = item ? item.tipo === 'presentacion_enlace' : null;
    let mode = isLink === false ? 'pdf' : 'enlace';
    const holder = h('div');
    const draw = () => {
      const tabs = item ? null : h('div', { class: 'builder-segmented', role: 'group', 'aria-label': 'Origen de la presentación' },
        [['enlace', 'Enlace de Google Slides o Canva'], ['pdf', 'Subir PDF']].map(([value, label]) => h('button', { type: 'button', 'aria-pressed': String(mode === value), class: mode === value ? 'is-on' : '', onclick: () => { mode = value; draw(); } }, label)));
      holder.replaceChildren(...[tabs, mode === 'pdf' ? documentForm(mod, 'presentacion', item) : linkForm(mod, item)].filter(Boolean));
    };
    draw();
    return holder;
  }
  function linkForm(mod, item) {
    const v = item?.raw;
    const title = h('input', { maxlength: 150, required: true, placeholder: 'Ej. El modelo OSI' }); title.value = v?.titulo || '';
    const url = h('input', { type: 'url', required: true, placeholder: 'https://docs.google.com/presentation/d/…' }); url.value = v?.url || '';
    const desc = h('textarea', { maxlength: 1000, rows: 3 }); desc.value = v?.descripcion || '';
    return h('form', { class: 'builder-form', onsubmit: async event => {
      event.preventDefault();
      const ok = await mutate(item ? `/videos/${item.id}` : `/modulos/${mod.id_modulo}/videos`, item ? 'PUT' : 'POST', { tipo_enlace: 'presentacion', titulo: title.value, url: url.value, descripcion: desc.value }, item ? 'Presentación actualizada.' : 'Presentación agregada.');
      if (ok && !item) { const added = contentOf(moduleById(mod.id_modulo)).filter(c => c.tipo === 'presentacion_enlace').sort((a, b) => b.id - a.id)[0]; select({ tipo: 'item', moduleId: mod.id_modulo, clase: 'video', id: added.id }); }
    } }, field('Título', title), field('Enlace de la presentación', url, 'En Google Slides o Canva, compártela como «Cualquier persona con el enlace». Se mostrará insertada en el aula.'),
    field('Descripción (opcional)', desc), h('div', { class: 'builder-actions' }, h('button', { type: 'submit', class: 'builder-button', disabled: !state.curso.activo }, item ? 'Guardar cambios' : 'Agregar presentación')));
  }
  function documentForm(mod, clase, item) {
    const d = item?.raw;
    const accept = clase === 'infografia' ? '.jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf' : '.pdf,application/pdf';
    const title = h('input', { maxlength: 150, required: true, placeholder: clase === 'infografia' ? 'Ej. Tipos de cable' : 'Ej. Guía del tema' }); title.value = d?.titulo || '';
    const desc = h('textarea', { maxlength: 1000, rows: 3 }); desc.value = d?.descripcion || '';
    const file = h('input', { type: 'file', accept, required: !item });
    const status = h('small', { class: 'builder-status' });
    const hint = clase === 'infografia' ? 'JPG, PNG, WebP o PDF · máximo 5 MB. El alumno podrá ampliarla.' : 'PDF · máximo 5 MB. Si tienes un PowerPoint, expórtalo a PDF.';
    file.addEventListener('change', () => { const f = file.files[0]; if (f && !title.value.trim()) title.value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 150); });
    return h('form', { class: 'builder-form', onsubmit: async event => {
      event.preventDefault();
      const f = file.files[0];
      if (f) {
        const ext = f.name.split('.').pop().toLowerCase();
        const allowed = clase === 'infografia' ? [...IMAGE_EXT, 'pdf'] : ['pdf'];
        if (!allowed.includes(ext) || !f.size || f.size > 5 * 1024 * 1024) { status.textContent = `Revisa el archivo: ${hint}`; status.classList.add('is-error'); return; }
        const body = new FormData();
        body.append('titulo', title.value.trim()); body.append('descripcion', desc.value.trim()); body.append('tipo_material', DOC_TYPE[clase]); body.append('archivo', f);
        status.textContent = 'Subiendo archivo…';
        const ok = await mutate(item ? `/documentos/${item.id}` : `/modulos/${mod.id_modulo}/documentos`, item ? 'PUT' : 'POST', body, item ? 'Archivo reemplazado. La versión anterior queda en el historial.' : 'Material agregado al módulo.');
        status.textContent = ok ? '' : `No se subió: ${lastError} Tu archivo sigue seleccionado para reintentar.`;
        status.classList.toggle('is-error', !ok);
        if (ok) {
          const docs = contentOf(moduleById(mod.id_modulo)).filter(c => c.clase === 'documento').sort((a, b) => b.id - a.id);
          select({ tipo: 'item', moduleId: mod.id_modulo, clase: 'documento', id: docs[0].id });
        }
      } else if (item) {
        await mutate(`/documentos/${item.id}/organizacion`, 'PATCH', { titulo: title.value, descripcion: desc.value, tipo_material: DOC_TYPE[clase], principal_id: null }, 'Material actualizado.');
        renderPanel();
      } else status.textContent = 'Selecciona un archivo.';
    } }, field('Título', title), field(item ? 'Reemplazar archivo (opcional)' : 'Archivo', file, hint), field('Descripción (opcional)', desc),
    h('div', { class: 'builder-actions' }, h('button', { type: 'submit', class: 'builder-button', disabled: !state.curso.activo }, item ? 'Guardar cambios' : 'Subir material')), status);
  }

  // ----- Examen del módulo y banco de preguntas
  function examConfigForm(config, onSave, { final = false } = {}) {
    const title = h('input', { maxlength: 150, required: true }); title.value = config.titulo;
    const intro = h('textarea', { maxlength: 2000, rows: 4 }); intro.value = config.introduccion;
    const perTry = h('input', { type: 'number', min: 1, max: 50, required: true, class: 'builder-input-short' }); perTry.value = config.preguntas_por_intento;
    const minimum = h('input', { type: 'number', min: 1, max: 100, required: true, class: 'builder-input-short' }); minimum.value = config.minimo_aprobacion;
    const published = h('input', { type: 'checkbox' }); published.checked = config.publicado;
    return h('form', { class: 'builder-form', onsubmit: event => {
      event.preventDefault();
      onSave({ titulo: title.value, introduccion: intro.value, preguntas_por_intento: Number(perTry.value), minimo_aprobacion: Number(minimum.value), publicado: published.checked });
    } },
    field('Título', title),
    field('Mensaje de introducción (lo ve el alumno antes de iniciar)', intro, 'Ejemplo: «Las preguntas se basan en los videos y el material que revisaste. Al iniciar, el material se bloquea hasta que envíes tus respuestas.»'),
    h('div', { class: 'builder-row' }, field('Preguntas por intento', perTry), field('Mínimo para aprobar (%)', minimum)),
    h('label', { class: 'builder-check' }, published, h('span', { text: final ? 'Publicar examen final' : 'Publicar examen (requiere el banco mínimo)' })),
    h('div', { class: 'builder-actions' }, h('button', { type: 'submit', class: 'builder-button', disabled: !state.curso.activo }, 'Guardar configuración')));
  }
  async function renderExam(mod) {
    panel(`MÓDULO ${moduleNumber(mod)} · EXAMEN`, 'Examen del módulo', h('p', { class: 'builder-hint', text: 'Cargando banco de preguntas…' }));
    try { if (!bank.has(mod.id_modulo)) await loadBank(mod.id_modulo); } catch (error) { toast(error.message, 'error'); return; }
    if (!isSel(['tipo', 'examen'], ['moduleId', mod.id_modulo])) return;
    const entry = evFor(mod.id_modulo), exam = entry.examen, questions = bank.get(mod.id_modulo);
    const items = contentOf(mod), n = moduleNumber(mod);
    const sources = items.map((c, j) => ({ tipo: c.clase, id: c.id, label: `${n}.${j + 1}. ${c.titulo}` }));
    const sourceLabel = f => f ? (sources.find(s => s.tipo === f.tipo && s.id === f.id)?.label || f.titulo) : 'Sin fuente';
    const stats = h('div', { class: 'builder-stats' },
      h('div', {}, h('small', { text: 'Preguntas por intento' }), h('strong', { text: String(exam.preguntas_por_intento) })),
      h('div', {}, h('small', { text: 'Mínimo para aprobar' }), h('strong', { text: `${exam.minimo_aprobacion} %` })),
      h('div', { class: exam.banco >= exam.banco_minimo ? 'is-ok' : 'is-warn' }, h('small', { text: 'Banco de preguntas' }), h('strong', { text: String(exam.banco) }),
        h('span', { text: exam.banco >= exam.banco_minimo ? `listo (mín. ${exam.banco_minimo})` : `faltan ${exam.banco_minimo - exam.banco} (mín. ${exam.banco_minimo})` })));
    const max = Math.max(1, ...entry.cobertura.map(c => c.n));
    const coverage = h('div', { class: 'builder-coverage' }, h('strong', { text: 'Cobertura por contenido' }),
      sources.map(s => {
        const count = entry.cobertura.find(c => (s.tipo === 'video' ? c.id_video : c.id_documento) === s.id)?.n || 0;
        return h('div', { class: 'builder-coverage-row' }, h('span', { text: s.label }), h('div', { class: 'builder-bar' }, h('span', { style: `width:${Math.round(count * 100 / max)}%` })), h('b', { text: `${count}` }));
      }),
      (() => { const none = entry.cobertura.find(c => !c.id_video && !c.id_documento)?.n || 0; return none ? h('div', { class: 'builder-coverage-row' }, h('span', { text: 'Sin fuente' }), h('div', { class: 'builder-bar' }, h('span', { style: `width:${Math.round(none * 100 / max)}%` })), h('b', { text: `${none}` })) : null; })());
    const editorHost = h('div');
    const openEditor = question => { editorHost.replaceChildren(questionEditor(mod, sources, question, () => editorHost.replaceChildren())); editorHost.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
    const list = h('div', { class: 'builder-questions' }, questions.length ? questions.map((q, i) => h('div', { class: 'builder-question' },
      h('span', { class: 'builder-question-n', text: String(i + 1) }),
      h('div', { class: 'builder-question-copy' }, h('strong', { text: q.pregunta }), h('small', { text: `Correcta: ${q.opciones[q.indice_correcto]} · ${q.opciones.length} opciones` })),
      h('span', { class: 'builder-tag', text: sourceLabel(q.fuente) }),
      h('div', { class: 'builder-question-actions' },
        h('button', { type: 'button', class: 'builder-link', disabled: !state.curso.activo, onclick: () => openEditor(q) }, 'Editar'),
        h('button', { type: 'button', class: 'builder-link is-danger', disabled: !state.curso.activo, onclick: async () => {
          if (!await UI.confirm({ title: '¿Quitar esta pregunta del banco?', message: q.pregunta, confirmText: 'Quitar', danger: true })) return;
          const data = await examRequest(`/modulos/${mod.id_modulo}/preguntas/${q.id_pregunta}`, 'DELETE', undefined, 'Pregunta retirada.');
          if (data) { bank.set(mod.id_modulo, data.preguntas); await loadEvaluations(); rerender(); }
        } }, 'Quitar')))) : h('p', { class: 'builder-hint', text: 'Aún no hay preguntas. Agrega al menos el triple de las que se muestran por intento para que cada intento sea diferente.' }));
    panel(`MÓDULO ${n} · EXAMEN ${n}.${items.length + 1}.`, exam.titulo,
      stats,
      examConfigForm(exam, async config => {
        const data = await examRequest(`/modulos/${mod.id_modulo}/examen`, 'PUT', config, config.publicado ? 'Examen guardado y publicado.' : 'Examen guardado.');
        if (data) { ev = data; rerender(); }
      }),
      coverage,
      h('div', { class: 'builder-section-head' }, h('h3', { text: `Banco de preguntas (${questions.length})` }),
        h('div', { class: 'builder-actions' },
          h('button', { type: 'button', class: 'builder-button', disabled: !state.curso.activo, onclick: () => openEditor(null) }, '+ Agregar pregunta'),
          h('button', { type: 'button', class: 'builder-button builder-button--ghost', disabled: !state.curso.activo, onclick: () => { editorHost.replaceChildren(importForm(mod, sources, () => editorHost.replaceChildren())); } }, 'Importar CSV / Excel'))),
      editorHost, list);
  }
  function questionEditor(mod, sources, question, close) {
    const text = h('textarea', { maxlength: 1000, rows: 3, required: true, placeholder: 'Escribe la pregunta' }); text.value = question?.pregunta || '';
    let options = question ? [...question.opciones] : ['', '', '', ''];
    let correct = question ? question.indice_correcto : 0;
    const name = `correcta-${Date.now()}`;
    const optionsHost = h('div', { class: 'builder-options' });
    const source = h('select', {}, h('option', { value: '', text: 'Sin fuente' }), sources.map(s => h('option', { value: `${s.tipo}:${s.id}`, text: s.label })));
    source.value = question?.fuente ? `${question.fuente.tipo}:${question.fuente.id}` : '';
    const drawOptions = () => {
      optionsHost.replaceChildren(...options.map((value, i) => {
        const input = h('input', { maxlength: 300, required: true, placeholder: `Opción ${'ABCDEF'[i]}`, 'aria-label': `Opción ${'ABCDEF'[i]}` }); input.value = value;
        input.addEventListener('input', () => { options[i] = input.value; });
        const radio = h('input', { type: 'radio', name, 'aria-label': `Marcar opción ${'ABCDEF'[i]} como correcta` }); radio.checked = correct === i;
        radio.addEventListener('change', () => { correct = i; });
        return h('div', { class: 'builder-option' }, h('label', { class: 'builder-option-correct' }, radio, h('span', { text: 'Correcta' })), input,
          h('button', { type: 'button', class: 'builder-link is-danger', disabled: options.length <= 2, 'aria-label': `Quitar opción ${'ABCDEF'[i]}`, onclick: () => { options.splice(i, 1); if (correct >= options.length) correct = 0; else if (correct > i) correct -= 1; drawOptions(); } }, 'Quitar'));
      }), h('button', { type: 'button', class: 'builder-link', disabled: options.length >= 6, onclick: () => { options.push(''); drawOptions(); } }, '+ Agregar opción'));
    };
    drawOptions();
    return h('form', { class: 'builder-form builder-question-editor', onsubmit: async event => {
      event.preventDefault();
      const [tipo, id] = source.value ? source.value.split(':') : [];
      const body = { pregunta: text.value, opciones: options.map(o => o.trim()), indice_correcto: correct, fuente: source.value ? { tipo, id: Number(id) } : null };
      const data = await examRequest(question ? `/modulos/${mod.id_modulo}/preguntas/${question.id_pregunta}` : `/modulos/${mod.id_modulo}/preguntas`, question ? 'PUT' : 'POST', body, question ? 'Pregunta actualizada.' : 'Pregunta agregada al banco.');
      if (data) { bank.set(mod.id_modulo, data.preguntas); await loadEvaluations(); rerender(); }
    } }, h('h3', { text: question ? 'Editar pregunta' : 'Nueva pregunta' }), field('Pregunta', text),
    h('div', { class: 'builder-field' }, h('span', { text: 'Opciones (marca la correcta)' }), optionsHost),
    field('¿De qué contenido sale?', source, 'Sirve para recomendar qué repasar cuando el alumno falla esta pregunta.'),
    h('div', { class: 'builder-actions' }, h('button', { type: 'submit', class: 'builder-button' }, 'Guardar pregunta'), h('button', { type: 'button', class: 'builder-button builder-button--ghost', onclick: close }, 'Cancelar')));
  }
  // CSV: pregunta, correcta (A-F), opción A … opción F, fuente (número como 1.2). Excel → «Guardar como CSV UTF-8».
  function parseCsv(text) {
    const rows = []; let row = [], cell = '', quoted = false;
    const delimiter = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (quoted) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') quoted = false; else cell += ch; }
      else if (ch === '"') quoted = true;
      else if (ch === delimiter) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i += 1; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(c => c.trim()));
  }
  function importForm(mod, sources, close) {
    const file = h('input', { type: 'file', accept: '.csv,text/csv' });
    const status = h('div', { class: 'builder-status' });
    let parsed = [];
    const template = () => {
      const csv = '﻿pregunta,correcta,opcion_a,opcion_b,opcion_c,opcion_d,opcion_e,opcion_f,fuente\n"¿Qué dispositivo conecta los equipos de una LAN?",A,Switch,Monitor,Teclado,Impresora,,,1.1\n';
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      const a = h('a', { href: url, download: 'plantilla-preguntas.csv' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
    };
    file.addEventListener('change', async () => {
      parsed = []; status.replaceChildren();
      const f = file.files[0]; if (!f) return;
      const rows = parseCsv((await f.text()).replace(/^﻿/, ''));
      if (rows.length && /pregunta/i.test(rows[0][0])) rows.shift();
      const errors = [];
      const n = moduleNumber(mod);
      rows.forEach((r, i) => {
        const [pregunta, letra, ...rest] = r.map(c => c.trim());
        const opciones = rest.slice(0, 6).filter(Boolean);
        const fuenteText = rest[6] || '';
        const indice = 'ABCDEF'.indexOf(String(letra).toUpperCase()) >= 0 ? 'ABCDEF'.indexOf(String(letra).toUpperCase()) : Number(letra) - 1;
        let fuente = null;
        if (fuenteText) {
          const match = fuenteText.replace(/\.$/, '').match(/^(\d+)\.(\d+)$/);
          const s = match && Number(match[1]) === n ? sources[Number(match[2]) - 1] : null;
          if (!s) { errors.push(`Fila ${i + 2}: la fuente «${fuenteText}» no existe en el Módulo ${n}.`); return; }
          fuente = { tipo: s.tipo, id: s.id };
        }
        if (!pregunta || opciones.length < 2 || !(indice >= 0 && indice < opciones.length)) { errors.push(`Fila ${i + 2}: revisa la pregunta, sus opciones y la letra correcta.`); return; }
        parsed.push({ pregunta, opciones, indice_correcto: indice, fuente });
      });
      status.append(h('p', { class: errors.length ? 'is-warn' : 'is-ok', text: `${parsed.length} preguntas listas para importar${errors.length ? ` · ${errors.length} filas con errores` : ''}.` }));
      if (errors.length) status.append(h('ul', {}, errors.slice(0, 8).map(e => h('li', { text: e }))));
      submit.disabled = !parsed.length || errors.length > 0;
    });
    const submit = h('button', { type: 'submit', class: 'builder-button', disabled: true }, 'Importar preguntas');
    return h('form', { class: 'builder-form builder-question-editor', onsubmit: async event => {
      event.preventDefault();
      const data = await examRequest(`/modulos/${mod.id_modulo}/preguntas`, 'POST', { preguntas: parsed }, `${parsed.length} preguntas importadas.`);
      if (data) { bank.set(mod.id_modulo, data.preguntas); await loadEvaluations(); rerender(); }
    } }, h('h3', { text: 'Importar preguntas desde Excel' }),
    h('p', { class: 'builder-hint', text: 'En Excel usa las columnas: pregunta, correcta (A-F), opcion_a … opcion_f y fuente (por ejemplo 1.2). Guarda el archivo como «CSV UTF-8» y súbelo aquí.' }),
    h('button', { type: 'button', class: 'builder-link', onclick: template }, 'Descargar plantilla'),
    field('Archivo CSV', file), status,
    h('div', { class: 'builder-actions' }, submit, h('button', { type: 'button', class: 'builder-button builder-button--ghost', onclick: close }, 'Cancelar')));
  }

  // ----- Examen final
  function renderFinal() {
    const final = ev.examen_final;
    const rows = activeModules().map((mod, i) => {
      const exam = evFor(mod.id_modulo)?.examen;
      const ok = mod.publicado && exam?.publicado;
      return h('li', { class: ok ? 'is-ok' : 'is-warn', text: `Módulo ${i + 1}: ${mod.titulo} · ${!mod.publicado ? 'borrador' : exam?.publicado ? `examen publicado (${exam.banco} preguntas)` : 'examen sin publicar'}` });
    });
    panel('CIERRE DEL CURSO', 'Examen final del curso',
      h('p', { class: 'builder-hint', text: `No tiene banco propio: en cada intento toma preguntas al azar de los bancos de todos los módulos, repartidas de forma pareja. Los bancos suman ${ev.banco_total} preguntas.` }),
      h('ul', { class: 'builder-checklist' }, rows.length ? rows : h('li', { class: 'is-warn', text: 'Aún no hay módulos.' })),
      examConfigForm(final, async config => {
        const data = await examRequest('/examen-final', 'PUT', config, config.publicado ? 'Examen final publicado.' : 'Examen final guardado.');
        if (data) { ev = data; rerender(); }
      }, { final: true }),
      h('div', { class: 'builder-note' }, h('strong', { text: 'Constancia automática. ' }), 'Se genera sola cuando el alumno tiene el pago completo, aprobó el examen de cada módulo y aprueba este examen final.'));
  }

  // ----- Galería pública del catálogo
  async function galleryRequest(path, method, body) {
    const response = await fetch(COURSE_API + path, { method, cache: 'no-store', signal: AbortSignal.timeout(90000), headers: { Authorization: `Bearer ${localStorage.getItem(TOKEN_KEY)}` }, ...(body ? { body } : {}) });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw Error(data?.mensaje || 'No se pudo actualizar la galería pública.');
    return data.imagenes;
  }
  function renderGallery() {
    const images = state.curso.imagenes_publicas || [];
    const file = h('input', { type: 'file', accept: '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp', required: true });
    const name = h('input', { maxlength: 150, required: true, placeholder: 'Ej. Proyecto final de impresión 3D' });
    file.addEventListener('change', () => { const f = file.files[0]; if (f && !name.value.trim()) name.value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 150); });
    const status = h('small', { class: 'builder-status' });
    const form = h('form', { class: 'builder-form', onsubmit: async event => {
      event.preventDefault();
      const f = file.files[0];
      if (!f || !/\.(jpe?g|png|webp)$/i.test(f.name) || !f.size || f.size > 5 * 1024 * 1024 || !name.value.trim()) { status.textContent = 'Selecciona una imagen JPG, PNG o WebP de hasta 5 MB y escribe su nombre.'; return; }
      const body = new FormData(); body.append('titulo', name.value.trim()); body.append('archivo', f);
      setBusy(true); status.textContent = 'Publicando imagen…';
      try { state.curso.imagenes_publicas = await galleryRequest(`/${courseId()}/imagenes`, 'POST', body); toast('Imagen publicada en la ficha del catálogo.'); }
      catch (error) { toast(error.message, 'error'); }
      finally { setBusy(false); rerender(); }
    } }, field('Imagen (JPG, PNG o WebP, máximo 5 MB)', file), field('Nombre de la imagen', name),
    h('div', { class: 'builder-actions' }, h('button', { type: 'submit', class: 'builder-button', disabled: !state.curso.activo }, 'Publicar imagen')), status);
    const list = h('div', { class: 'builder-gallery' }, images.length ? images.map(item => h('figure', {},
      h('img', { src: `${COURSE_API}/${courseId()}/imagenes/${item.id_imagen}`, alt: item.titulo, loading: 'lazy' }),
      h('figcaption', { text: item.titulo }),
      h('button', { type: 'button', class: 'builder-link is-danger', disabled: !state.curso.activo, onclick: async () => {
        if (!await UI.confirm({ title: `¿Quitar «${item.titulo}» de la ficha pública?`, message: 'La imagen dejará de mostrarse a los visitantes del curso.', confirmText: 'Quitar imagen', danger: true })) return;
        setBusy(true);
        try { state.curso.imagenes_publicas = await galleryRequest(`/${courseId()}/imagenes/${item.id_imagen}`, 'DELETE'); toast('Imagen retirada.'); }
        catch (error) { toast(error.message, 'error'); }
        finally { setBusy(false); rerender(); }
      } }, 'Quitar'))) : h('p', { class: 'builder-hint', text: 'Aún no hay imágenes públicas. La ficha del curso mostrará una ilustración temporal.' }));
    panel('VISTA PREVIA PÚBLICA', 'Imágenes del catálogo', h('p', { class: 'builder-hint', text: 'Estas imágenes las ve cualquier visitante en la ficha del curso. No subas aquí material reservado a alumnos.' }), form, list);
  }

  // ---------------------------------------------------------------- Carga
  async function loadCourse() {
    const id = $('courses').value;
    const url = new URL(location.href);
    if (id) url.searchParams.set('curso', id); else url.searchParams.delete('curso');
    history.replaceState(null, '', url);
    state = null; ev = null; sel = null; bank.clear();
    $('workspace').hidden = true; renderStatus();
    if (!id) { message('Selecciona un curso para organizar sus módulos.'); return; }
    message('Cargando curso…');
    try {
      const data = await request(`/admin/cursos/${id}`);
      state = { curso: data.curso, modulos: data.modulos };
      await loadEvaluations();
      $('builder-title').textContent = state.curso.nombre;
      $('workspace').hidden = false; message('');
      rerender();
    } catch (error) { message(error.message, true); }
  }
  async function init() {
    if ($('aula-year')) $('aula-year').textContent = String(new Date().getFullYear());
    try {
      courses = (await request('/admin/cursos')).cursos;
      for (const course of courses) $('courses').append(h('option', { value: course.id_curso, text: course.nombre + (course.activo ? '' : ' (desactivado)') }));
      $('courses').addEventListener('change', loadCourse);
      const selected = new URLSearchParams(location.search).get('curso');
      if (selected && courses.some(c => String(c.id_curso) === selected)) { $('courses').value = selected; await loadCourse(); }
      else message('Selecciona un curso para organizar sus módulos.');
    } catch (error) { message(error.message, true); }
  }
  init();
})();
