/* Aula del alumno: temario numerado por módulo, videos obligatorios, material
   de apoyo y exámenes. El servidor decide qué está desbloqueado; esta página
   solo refleja ese estado y nunca recibe las respuestas correctas. */
(() => {
  'use strict';
  const API_ROOT = 'https://yesems-sistema-1.onrender.com/api';
  const API = `${API_ROOT}/aula`;
  const TOKEN_KEY = 'yesems_token';
  const SEND_EVERY = 10; // segundos de reproducción entre cada envío de avance
  const $ = id => document.getElementById(id);
  const inscripcion = new URLSearchParams(location.search).get('inscripcion');
  const KIND = { video: 'Video', presentacion_enlace: 'Presentación', presentacion: 'Presentación', infografia: 'Infografía', pdf: 'Lectura PDF' };

  let ruta = null;
  let view = null; // { tipo: 'contenido', moduleId, index } | { tipo: 'examen', idExamen } | { tipo: 'intento' } | { tipo: 'resultado', data }
  const openModules = new Set();
  let intento = null, answers = [], qi = 0;
  let blobUrl = null, player = null, tracker = null, ytPromise = null;

  // ---------------------------------------------------------------- DOM helpers
  function h(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs || {})) {
      if (value === null || value === undefined || value === false) continue;
      if (name === 'class') node.className = value;
      else if (name === 'text') node.textContent = value;
      else if (name.startsWith('on')) node.addEventListener(name.slice(2).toLowerCase(), value);
      else if (name === 'style') node.setAttribute('style', value);
      else node.setAttribute(name, value === true ? '' : String(value));
    }
    for (const child of children.flat()) if (child !== null && child !== undefined && child !== false) node.append(child);
    return node;
  }
  const ICONS = {
    play: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M10 9l5 3-5 3z"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
    slides: '<rect x="2" y="3" width="20" height="13" rx="2"/><path d="M12 16v5M8 21h8"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    exam: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    next: '<path d="M9 6l6 6-6 6"/>',
    up: '<path d="M6 15l6-6 6 6"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    flag: '<path d="M4 22V4l8 4 8-4v12l-8 4-8-4"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M8.5 13.5L7 22l5-3 5 3-1.5-8.5"/>',
  };
  function icon(name, size = 18) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round'); svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = ICONS[name]; // Contenido fijo de esta página, nunca datos del servidor.
    return svg;
  }
  const iconFor = tipo => ({ video: 'play', presentacion_enlace: 'slides', presentacion: 'slides', infografia: 'image', pdf: 'file' })[tipo] || 'file';
  const message = (text, error = false) => { $('feedback').textContent = text; $('feedback').classList.toggle('is-error', error); };
  const formatTime = seconds => { const s = Math.max(0, Math.round(seconds || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  // ---------------------------------------------------------------- API
  async function request(path, method = 'GET', body, { raw = false, root = API } = {}) {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) { showLogin(); throw Error('Inicia sesión para entrar a tu aula.'); }
    const response = await fetch(root + path, {
      method, cache: 'no-store', signal: AbortSignal.timeout(30000), keepalive: method === 'POST' && path.includes('/avance'),
      headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (response.status === 401) { localStorage.removeItem(TOKEN_KEY); showLogin(); throw Error('Tu sesión terminó. Inicia sesión de nuevo.'); }
    if (raw && response.ok) return response;
    const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null;
    if (!response.ok) throw Object.assign(Error(data?.mensaje || 'No se pudo completar la acción. Intenta nuevamente.'), { status: response.status });
    return data;
  }
  function showLogin() { $('workspace').hidden = true; $('login').hidden = false; }

  // ---------------------------------------------------------------- Estado
  const findModule = id => ruta.modulos.find(m => m.id_modulo === id);
  function currentModule() { return ruta.modulos.find(m => m.estado === 'en_curso') || ruta.modulos.at(-1); }
  function defaultView() {
    const mod = currentModule();
    if (!mod) return null;
    const pending = mod.contenido.findIndex(c => c.obligatorio && !c.visto);
    if (pending >= 0) return { tipo: 'contenido', moduleId: mod.id_modulo, index: pending };
    if (mod.examen?.desbloqueado) return { tipo: 'examen', idExamen: mod.examen.id_examen };
    if (mod.estado === 'aprobado' && ruta.examen_final) return { tipo: 'examen', idExamen: ruta.examen_final.id_examen };
    return mod.contenido.length ? { tipo: 'contenido', moduleId: mod.id_modulo, index: 0 } : null;
  }
  // Pasos navegables en orden: contenido de cada módulo, su examen y el examen final.
  function steps() {
    const list = [];
    for (const mod of ruta.modulos) {
      mod.contenido.forEach((item, index) => list.push({ view: { tipo: 'contenido', moduleId: mod.id_modulo, index }, label: item.numero, locked: mod.estado === 'bloqueado' }));
      if (mod.examen) list.push({ view: { tipo: 'examen', idExamen: mod.examen.id_examen }, label: mod.examen.numero, locked: mod.estado === 'bloqueado' });
    }
    if (ruta.examen_final) list.push({ view: { tipo: 'examen', idExamen: ruta.examen_final.id_examen }, label: 'Final', locked: !ruta.modulos.every(m => m.estado === 'aprobado') });
    return list;
  }
  const sameView = (a, b) => a && b && a.tipo === b.tipo && (a.tipo === 'examen' ? a.idExamen === b.idExamen : a.moduleId === b.moduleId && a.index === b.index);

  async function refresh() {
    ruta = await request(`/mia/${inscripcion}`);
    renderHeader(); renderSyllabus();
  }
  async function load() {
    if (!/^[1-9]\d*$/.test(inscripcion || '')) { message('Abre el aula desde tu inscripción en Mi panel.', true); return; }
    message('Cargando tu aula…');
    try {
      await refresh();
      $('workspace').hidden = false; message('');
      if (ruta.examen_en_curso) { await resumeAttempt(); return; }
      if (!ruta.modulos.length) { renderEmpty(); return; }
      go(defaultView());
    } catch (error) { message(error.message, true); }
  }

  // ---------------------------------------------------------------- Encabezado y temario
  function renderHeader() {
    $('course-title').textContent = ruta.curso.nombre;
    document.title = `${ruta.curso.nombre} | Mi aula YES EMS`;
    const pct = ruta.progreso.porcentaje;
    $('course-progress').hidden = false;
    $('course-percent').textContent = `${pct} %`;
    $('course-track').setAttribute('aria-valuenow', pct);
    $('course-track').firstElementChild.style.width = `${pct}%`;
    $('course-count').textContent = `${ruta.progreso.completados} de ${ruta.progreso.total} módulos aprobados${ruta.constancia ? ' · constancia lista' : ''}`;
  }

  function statusRing(state) {
    const ring = h('span', { class: `ruta-ring is-${state}` });
    ring.append(icon(state === 'done' ? 'check' : state === 'lock' ? 'lock' : 'next', 14));
    return ring;
  }
  function itemMeta(item) {
    if (item.tipo === 'video' && item.obligatorio) return item.visto ? 'Visto' : `${item.porcentaje} %`;
    return '';
  }
  function renderSyllabus() {
    const nav = $('syllabus');
    const inExam = Boolean(ruta.examen_en_curso);
    const children = [];
    if (!openModules.size) { const current = currentModule(); if (current) openModules.add(current.id_modulo); }
    for (const mod of ruta.modulos) {
      const open = openModules.has(mod.id_modulo);
      const locked = mod.estado === 'bloqueado';
      const vistos = mod.contenido.filter(c => c.obligatorio && c.visto).length, obligatorios = mod.contenido.filter(c => c.obligatorio).length;
      const sub = locked ? 'Bloqueado · aprueba el módulo anterior' : mod.estado === 'aprobado' ? `Aprobado${mod.examen?.mejor_calificacion != null ? ` · ${mod.examen.mejor_calificacion} %` : ''}` : `En curso · ${vistos} de ${obligatorios} videos vistos`;
      const header = h('button', { type: 'button', class: 'ruta-module-toggle', 'aria-expanded': String(open), onclick: () => { if (open) openModules.delete(mod.id_modulo); else openModules.add(mod.id_modulo); renderSyllabus(); } },
        h('span', { class: 'ruta-module-copy' }, h('strong', { text: `Módulo ${mod.numero}: ${mod.titulo}` }), h('small', { class: `is-${mod.estado}`, text: sub })),
        h('span', { class: 'ruta-module-chevron' }, icon(open ? 'up' : 'down')));
      const items = [];
      if (open) {
        mod.contenido.forEach((item, index) => {
          const target = { tipo: 'contenido', moduleId: mod.id_modulo, index };
          const disabled = locked || inExam;
          const state = disabled ? 'lock' : (item.obligatorio ? item.visto : false) ? 'done' : 'open';
          items.push(h('button', { type: 'button', class: `ruta-item${sameView(view, target) ? ' is-current' : ''}`, disabled, 'aria-current': sameView(view, target) ? 'step' : null, onclick: () => go(target) },
            statusRing(state),
            h('span', { class: 'ruta-item-copy' }, h('span', {}, h('b', { text: item.numero }), ` ${item.titulo}`),
              h('small', { text: `${KIND[item.tipo] || 'Material'}${item.duracion_seg ? ` · ${formatTime(item.duracion_seg)}` : ''}${item.obligatorio ? '' : ' · apoyo'}` })),
            h('span', { class: 'ruta-item-meta', text: itemMeta(item) })));
        });
        if (mod.examen) {
          const ex = mod.examen;
          const target = { tipo: 'examen', idExamen: ex.id_examen };
          const disabled = locked || (inExam && !ex.en_curso);
          const state = ex.aprobado ? 'done' : (disabled || !ex.desbloqueado) && !ex.en_curso ? 'lock' : 'open';
          items.push(h('button', { type: 'button', class: `ruta-item ruta-item--exam${sameView(view, target) || ex.en_curso ? ' is-current' : ''}`, disabled, onclick: () => go(target) },
            statusRing(state),
            h('span', { class: 'ruta-item-copy' }, h('span', {}, h('b', { text: ex.numero }), ` ${ex.titulo}`),
              h('small', { text: `Examen · ${ex.preguntas_por_intento} preguntas · mínimo ${ex.minimo_aprobacion} %` })),
            h('span', { class: 'ruta-item-meta', text: ex.aprobado ? `${ex.mejor_calificacion} %` : ex.en_curso ? 'En curso' : ex.intentos ? `${ex.intentos} int.` : '' })));
        } else if (!locked) {
          items.push(h('p', { class: 'ruta-item-note', text: 'El examen de este módulo está en preparación.' }));
        }
      }
      children.push(h('section', { class: `ruta-module is-${mod.estado}` }, header, items.length ? h('div', { class: 'ruta-module-items' }, items) : null));
    }
    const final = ruta.examen_final;
    const allPassed = ruta.modulos.length > 0 && ruta.modulos.every(m => m.estado === 'aprobado');
    if (final) {
      const target = { tipo: 'examen', idExamen: final.id_examen };
      const disabled = !allPassed || (inExam && !final.en_curso);
      children.push(h('button', { type: 'button', class: `ruta-tail${sameView(view, target) ? ' is-current' : ''}`, disabled, onclick: () => go(target) },
        statusRing(final.aprobado ? 'done' : disabled ? 'lock' : 'open'),
        h('span', { class: 'ruta-item-copy' }, h('strong', { text: final.titulo }), h('small', { text: final.aprobado ? `Aprobado · ${final.mejor_calificacion} %` : allPassed ? `${final.preguntas_por_intento} preguntas · mínimo ${final.minimo_aprobacion} %` : 'Aprueba todos los módulos' }))));
    }
    children.push(h('button', { type: 'button', class: 'ruta-tail', disabled: !ruta.constancia || inExam, onclick: downloadCertificate },
      statusRing(ruta.constancia ? 'done' : 'lock'),
      h('span', { class: 'ruta-item-copy' }, h('strong', { text: 'Constancia' }), h('small', { text: ruta.constancia ? `Folio ${ruta.constancia.folio} · descargar` : 'Aprueba el examen final' }))));
    if (inExam) children.push(h('p', { class: 'ruta-lock-note' }, icon('lock'), 'Videos y material bloqueados mientras presentas el examen.'));
    nav.replaceChildren(...children);
  }

  // ---------------------------------------------------------------- Navegación
  function cleanupStage() {
    stopTracking(true);
    if (player) { try { player.destroy(); } catch { /* el reproductor ya no existe */ } player = null; }
    if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; }
  }
  function go(target) {
    if (!target) { renderEmpty(); return; }
    cleanupStage();
    view = target;
    if (target.tipo === 'contenido') {
      openModules.add(target.moduleId);
      renderSyllabus(); renderContent();
    } else if (target.tipo === 'examen') {
      const mod = ruta.modulos.find(m => m.examen?.id_examen === target.idExamen);
      if (mod) openModules.add(mod.id_modulo);
      renderSyllabus(); renderIntro(target.idExamen);
    }
    $('stage').focus?.({ preventScroll: true });
    if (window.innerWidth < 900) $('stage').scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  function stage(...children) { $('stage').replaceChildren(...children); }
  function renderEmpty() {
    stage(h('div', { class: 'ruta-card ruta-empty' }, h('h2', { text: 'Tu curso está en preparación' }),
      h('p', { text: 'Administración aún no publica módulos. Vuelve pronto: aquí aparecerán tus videos, materiales y exámenes.' })));
  }
  function navFooter() {
    const list = steps();
    const index = list.findIndex(s => sameView(s.view, view));
    const prev = list[index - 1], next = list[index + 1];
    return h('div', { class: 'ruta-stage-nav' },
      h('button', { type: 'button', class: 'ruta-button ruta-button--ghost', disabled: !prev || prev.locked, onclick: () => go(prev.view) }, `← ${prev ? `${prev.label} Anterior` : 'Anterior'}`),
      h('button', { type: 'button', class: 'ruta-button', disabled: !next || next.locked, onclick: () => go(next.view) }, `${next ? `Siguiente ${next.label}` : 'Siguiente'} →`));
  }

  // ---------------------------------------------------------------- Contenido
  function renderContent() {
    const mod = findModule(view.moduleId);
    const item = mod?.contenido[view.index];
    if (!mod || !item) { go(defaultView()); return; }
    const heading = h('div', { class: 'ruta-stage-heading' },
      h('span', { class: 'ruta-eyebrow', text: `MÓDULO ${mod.numero} · ${(KIND[item.tipo] || 'Material').toUpperCase()}${item.obligatorio ? ' · OBLIGATORIO' : ' · APOYO'}` }),
      h('h2', {}, h('span', { class: 'ruta-num', text: item.numero }), ` ${item.titulo}`));
    const body = h('div', { class: 'ruta-viewer' });
    const card = h('article', { class: 'ruta-card' }, heading, body, item.descripcion ? h('p', { class: 'ruta-description', text: item.descripcion }) : null, navFooter());
    stage(card);
    if (!item.disponible) { body.append(h('p', { class: 'ruta-notice', text: 'Este contenido no está disponible en este momento.' })); return; }
    if (item.tipo === 'video') renderVideo(body, item);
    else if (item.tipo === 'presentacion_enlace') renderEmbed(body, item);
    else renderDocument(body, item);
  }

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
  function renderVideo(body, item) {
    const target = view;
    const frame = h('div', { class: 'ruta-video' }, h('div', { id: 'yt-player' }));
    const bar = h('div', { class: 'ruta-track ruta-track--video', role: 'progressbar', 'aria-label': 'Avance del video', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': item.porcentaje }, h('span', { style: `width:${item.porcentaje}%` }));
    const label = h('strong', { class: item.visto ? 'is-done' : '', text: item.visto ? 'Visto' : `${item.porcentaje} % visto` });
    const help = h('small', { text: item.visto ? 'Ya cuenta para desbloquear el examen. Puedes volver a verlo cuando quieras.' : 'Para que cuente, reprodúcelo hasta el final. Adelantar el video no suma tiempo.' });
    body.append(frame, h('div', { class: 'ruta-video-progress' }, bar, label), help);
    const update = avance => {
      bar.setAttribute('aria-valuenow', avance.porcentaje); bar.firstElementChild.style.width = `${avance.porcentaje}%`;
      label.textContent = avance.visto ? 'Visto' : `${avance.porcentaje} % visto`; label.classList.toggle('is-done', avance.visto);
    };
    loadYouTube().then(YT => {
      if (view !== target || !document.getElementById('yt-player')) return;
      player = new YT.Player('yt-player', {
        videoId: item.youtube_id,
        playerVars: { rel: 0, modestbranding: 1, playsinline: 1, origin: location.origin },
        events: { onStateChange: event => onPlayerState(event, item, update) },
      });
    }).catch(() => {
      frame.replaceChildren(h('div', { class: 'ruta-video-error' }, h('strong', { text: 'No se pudo cargar el reproductor de YouTube.' }),
        h('p', { text: 'Revisa tu conexión o desactiva bloqueadores de contenido y vuelve a abrir este video. Verlo fuera del aula no cuenta para tu avance.' })));
    });
  }
  // Solo se suman segundos reproducidos de forma continua; un salto en la barra se ignora.
  function onPlayerState(event, item, update) {
    const PLAYING = 1, PAUSED = 2, ENDED = 0;
    if (event.data === PLAYING && !tracker) {
      let last = player.getCurrentTime(), pending = 0;
      tracker = { item, update, flush: null, timer: null };
      tracker.flush = async (force = false) => {
        const seconds = Math.min(60, Math.floor(pending));
        if (!seconds || (!force && seconds < SEND_EVERY)) return;
        pending -= seconds;
        try {
          const { avance } = await request(`/mia/${inscripcion}/videos/${item.id}/avance`, 'POST', { segundos: seconds });
          update(avance);
          if (avance.visto && !item.visto) {
            item.visto = true;
            UI.toast(`Completaste ${item.numero} ${item.titulo}`, 'success');
            await refresh();
          }
        } catch (error) { if (error.status === 423 || error.status === 403) { stopTracking(); message(error.message, true); } }
      };
      tracker.timer = setInterval(() => {
        if (!player || player.getPlayerState?.() !== PLAYING) return;
        const now = player.getCurrentTime();
        const delta = now - last; last = now;
        if (delta > 0 && delta <= 2.5) pending += delta;
        if (pending >= SEND_EVERY) tracker.flush();
      }, 1000);
    } else if ((event.data === PAUSED || event.data === ENDED) && tracker) {
      stopTracking(true);
    }
  }
  function stopTracking(flush = false) {
    if (!tracker) return;
    clearInterval(tracker.timer);
    if (flush) tracker.flush(true);
    tracker = null;
  }

  function renderEmbed(body, item) {
    body.append(h('div', { class: 'ruta-embed' }, h('iframe', { src: item.url, title: item.titulo, loading: 'lazy', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin', allow: 'fullscreen' })));
  }
  async function renderDocument(body, item) {
    const target = view;
    const loading = h('p', { class: 'ruta-notice', text: 'Abriendo material…' });
    body.append(loading);
    try {
      const response = await request(`/mia/${inscripcion}/documentos/${item.id}`, 'GET', undefined, { raw: true });
      const blob = await response.blob();
      if (view !== target) return;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      blobUrl = URL.createObjectURL(blob);
      const ext = String(item.extension || '').toLowerCase();
      const download = h('a', { class: 'ruta-button ruta-button--ghost', href: blobUrl, download: `${item.titulo.replace(/[\\/:*?"<>|]/g, '_')}.${ext || 'pdf'}` }, 'Descargar');
      if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
        const img = h('img', { src: blobUrl, alt: item.titulo, class: 'ruta-image' });
        const zoom = h('button', { type: 'button', class: 'ruta-button', onclick: () => openImage(blobUrl, item.titulo) }, 'Ampliar');
        loading.replaceWith(h('button', { type: 'button', class: 'ruta-image-button', 'aria-label': `Ampliar ${item.titulo}`, onclick: () => openImage(blobUrl, item.titulo) }, img), h('div', { class: 'ruta-actions' }, zoom, download));
      } else if (ext === 'pdf') {
        loading.replaceWith(h('div', { class: 'ruta-embed ruta-embed--pdf' }, h('iframe', { src: blobUrl, title: item.titulo })), h('div', { class: 'ruta-actions' }, download));
      } else {
        loading.replaceWith(h('p', { class: 'ruta-notice', text: 'Este archivo no se puede ver dentro del aula. Descárgalo para abrirlo.' }), h('div', { class: 'ruta-actions' }, download));
      }
    } catch (error) { loading.textContent = error.message; loading.classList.add('is-error'); }
  }
  function openImage(url, title) {
    const dialog = h('dialog', { class: 'ruta-lightbox', 'aria-label': title },
      h('button', { type: 'button', class: 'ruta-button', onclick: () => dialog.close() }, 'Cerrar'), h('img', { src: url, alt: title }));
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog); dialog.showModal();
  }

  // ---------------------------------------------------------------- Exámenes
  async function renderIntro(idExamen) {
    stage(h('div', { class: 'ruta-card' }, h('p', { class: 'ruta-notice', text: 'Cargando examen…' })));
    let info;
    try { info = await request(`/mia/${inscripcion}/examenes/${idExamen}`); } catch (error) { stage(h('div', { class: 'ruta-card' }, h('p', { class: 'ruta-notice is-error', text: error.message }))); return; }
    if (!sameView(view, { tipo: 'examen', idExamen })) return;
    const ex = info.examen;
    const isRetry = info.historial.length > 0 && !ex.aprobado;
    const scope = ex.es_final ? 'EXAMEN FINAL DEL CURSO' : `MÓDULO ${ex.modulo.numero} · ${ex.modulo.titulo.toUpperCase()}`;
    const facts = h('div', { class: 'ruta-facts' },
      h('div', {}, h('small', { text: 'Preguntas' }), h('strong', { text: String(ex.preguntas_por_intento) })),
      h('div', {}, h('small', { text: 'Para aprobar' }), h('strong', { text: `${ex.minimo_aprobacion} %` })),
      h('div', {}, h('small', { text: 'Material' }), h('strong', { class: 'is-small', text: 'Bloqueado al iniciar' })));
    const parts = [
      h('span', { class: 'ruta-eyebrow', text: ex.aprobado ? `${scope} · APROBADO` : `ANTES DE COMENZAR · INTENTO ${info.historial.length + 1}` }),
      h('h2', {}, ex.es_final ? null : h('span', { class: 'ruta-num', text: ex.numero }), ` ${ex.titulo}`),
      h('p', { class: 'ruta-eyebrow ruta-eyebrow--muted', text: ex.aprobado ? '' : scope }),
      ex.introduccion ? h('p', { class: 'ruta-intro', text: ex.introduccion }) : null,
    ];
    if (ex.aprobado) {
      parts.push(h('div', { class: 'ruta-banner is-success', text: `Aprobaste este examen con ${ex.mejor_calificacion} %.` }));
      if (ex.es_final && info.constancia) parts.push(h('div', { class: 'ruta-actions' }, h('button', { type: 'button', class: 'ruta-button ruta-button--accent', onclick: downloadCertificate }, 'Descargar constancia')));
    } else {
      if (isRetry) {
        parts.push(h('div', { class: 'ruta-banner is-info' }, h('strong', { text: 'Este intento tendrá preguntas diferentes al anterior.' }),
          info.recomendaciones.length ? ' Antes de iniciar, te recomendamos repasar:' : null));
        if (info.recomendaciones.length) parts.push(recommendationList(info.recomendaciones));
      }
      parts.push(facts);
      if (ex.motivo_bloqueo) parts.push(h('div', { class: 'ruta-banner is-warning' }, icon('lock'), ` ${ex.motivo_bloqueo}`));
      const review = reviewTarget(ex);
      parts.push(h('div', { class: 'ruta-actions' },
        h('button', { type: 'button', class: 'ruta-button ruta-button--primary', disabled: Boolean(ex.motivo_bloqueo), onclick: () => startAttempt(ex.id_examen) }, ex.en_curso ? 'Continuar examen' : 'Iniciar examen'),
        review ? h('button', { type: 'button', class: 'ruta-button ruta-button--ghost', onclick: () => go(review) }, 'Repasar primero') : null));
    }
    if (info.historial.length) {
      parts.push(h('details', { class: 'ruta-history' }, h('summary', { text: `Intentos anteriores (${info.historial.length})` }),
        h('ul', {}, info.historial.map(t => h('li', { text: `Intento ${t.numero}: ${t.calificacion} % · ${t.aprobado ? 'aprobado' : 'no aprobado'} · ${new Date(t.enviado_at).toLocaleString('es-MX')}` })))));
    }
    stage(h('article', { class: 'ruta-card ruta-card--narrow' }, parts));
  }
  function reviewTarget(ex) {
    if (ex.es_final) { const first = ruta.modulos[0]; return first?.contenido.length ? { tipo: 'contenido', moduleId: first.id_modulo, index: 0 } : null; }
    const mod = ruta.modulos.find(m => m.examen?.id_examen === ex.id_examen);
    return mod?.contenido.length ? { tipo: 'contenido', moduleId: mod.id_modulo, index: 0 } : null;
  }
  function targetForRecommendation(r) {
    for (const mod of ruta.modulos) {
      if (r.tipo === 'modulo' && mod.id_modulo === r.id) return mod.contenido.length ? { tipo: 'contenido', moduleId: mod.id_modulo, index: 0 } : null;
      const index = mod.contenido.findIndex(c => c.id === r.id && c.tipo === r.tipo);
      if (index >= 0) return { tipo: 'contenido', moduleId: mod.id_modulo, index };
    }
    return null;
  }
  function recommendationList(items) {
    return h('ul', { class: 'ruta-recommendations' }, items.map(r => {
      const target = targetForRecommendation(r);
      const text = r.tipo === 'modulo' ? `Módulo ${r.modulo}: ${r.titulo}` : `${r.numero} ${KIND[r.tipo] || 'Material'}: ${r.titulo}`;
      return h('li', {}, icon(r.tipo === 'modulo' ? 'file' : iconFor(r.tipo)),
        h('span', {}, h('strong', { text }), ` · fallaste ${r.fallos} ${r.fallos === 1 ? 'pregunta' : 'preguntas'} de este tema`),
        target && !ruta.examen_en_curso ? h('button', { type: 'button', class: 'ruta-link', onclick: () => go(target) }, 'Repasar') : null);
    }));
  }

  const storageKey = () => `yesems_examen_${inscripcion}_${intento.id_intento}`;
  function saveAnswers() { try { sessionStorage.setItem(storageKey(), JSON.stringify(answers)); } catch { /* almacenamiento lleno o bloqueado */ } }
  function restoreAnswers() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey()) || 'null');
      if (Array.isArray(saved) && saved.length === intento.preguntas.length) return saved.map(v => Number.isInteger(v) ? v : null);
    } catch { /* respuestas guardadas ilegibles */ }
    return intento.preguntas.map(() => null);
  }
  async function startAttempt(idExamen) {
    try {
      intento = (await request(`/mia/${inscripcion}/examenes/${idExamen}/intentos`, 'POST')).intento;
      answers = restoreAnswers(); qi = Math.max(0, answers.findIndex(a => a === null));
      cleanupStage();
      view = { tipo: 'intento' };
      await refresh();
      renderQuestion();
    } catch (error) { UI.toast(error.message, 'error'); await refresh().catch(() => {}); }
  }
  async function resumeAttempt() {
    intento = (await request(`/mia/${inscripcion}/intento-abierto`)).intento;
    if (!intento) { go(defaultView()); return; }
    answers = restoreAnswers(); qi = Math.max(0, answers.findIndex(a => a === null));
    view = { tipo: 'intento' };
    renderSyllabus(); renderQuestion();
    message('Tienes un examen en curso. Tus videos y materiales se desbloquean al enviarlo.');
  }
  function renderQuestion() {
    const total = intento.preguntas.length;
    const q = intento.preguntas[qi];
    const answered = answers.filter(a => a !== null).length;
    const name = `pregunta-${qi}`;
    const options = h('div', { class: 'ruta-options', role: 'radiogroup', 'aria-labelledby': 'question-text' }, q.opciones.map((text, i) => {
      const input = h('input', { type: 'radio', name, value: i, checked: answers[qi] === i, onchange: () => { answers[qi] = i; saveAnswers(); renderQuestion(); } });
      return h('label', { class: `ruta-option${answers[qi] === i ? ' is-selected' : ''}` }, input, h('span', { class: 'ruta-option-letter', text: 'ABCDEF'[i] }), h('span', { text }));
    }));
    const dots = h('div', { class: 'ruta-dots', 'aria-label': 'Ir a una pregunta' }, intento.preguntas.map((_, i) =>
      h('button', { type: 'button', class: `${answers[i] !== null ? 'is-answered' : ''}${i === qi ? ' is-current' : ''}`, 'aria-label': `Pregunta ${i + 1}${answers[i] !== null ? ', respondida' : ''}`, 'aria-current': i === qi ? 'step' : null, onclick: () => { qi = i; renderQuestion(); } }, String(i + 1))));
    stage(h('article', { class: 'ruta-card ruta-card--narrow ruta-exam' },
      h('div', { class: 'ruta-exam-top' }, h('span', { class: 'ruta-eyebrow', text: `${intento.titulo.toUpperCase()} · PREGUNTA ${qi + 1} DE ${total} · INTENTO ${intento.numero}` }), h('small', { text: `Respondidas: ${answered} de ${total}` })),
      h('div', { class: 'ruta-track' }, h('span', { style: `width:${Math.round(answered * 100 / total)}%` })),
      h('h2', { id: 'question-text', class: 'ruta-question', text: q.pregunta }),
      options, dots,
      h('div', { class: 'ruta-stage-nav' },
        h('button', { type: 'button', class: 'ruta-button ruta-button--ghost', disabled: qi === 0, onclick: () => { qi -= 1; renderQuestion(); } }, '← Anterior'),
        qi < total - 1
          ? h('button', { type: 'button', class: 'ruta-button', onclick: () => { qi += 1; renderQuestion(); } }, 'Siguiente →')
          : h('button', { type: 'button', class: 'ruta-button ruta-button--accent', disabled: answered < total, onclick: submitAttempt }, answered < total ? `Faltan ${total - answered}` : 'Enviar examen'))));
  }
  async function submitAttempt() {
    if (answers.some(a => a === null)) return;
    const ok = await UI.confirm({ title: '¿Enviar tus respuestas?', message: 'Ya no podrás cambiarlas. Se calificará de inmediato.', confirmText: 'Enviar examen' });
    if (!ok) return;
    try {
      const result = await request(`/mia/${inscripcion}/intentos/${intento.id_intento}/envio`, 'POST', { respuestas: answers });
      try { sessionStorage.removeItem(storageKey()); } catch { /* sin almacenamiento */ }
      intento = null; answers = [];
      await refresh();
      view = { tipo: 'resultado' };
      renderSyllabus(); renderResult(result);
      message('');
    } catch (error) { UI.toast(error.message, 'error'); }
  }
  function renderResult({ intento: res, recomendaciones, constancia }) {
    const passed = res.aprobado;
    const mod = ruta.modulos.find(m => m.examen?.id_examen === res.id_examen);
    const score = h('div', { class: `ruta-score ${passed ? 'is-pass' : 'is-fail'}`, text: `${res.calificacion} %` });
    const title = passed ? (res.es_final ? '¡Aprobaste el curso!' : `¡Aprobaste el Módulo ${mod?.numero}!`) : `Aún no alcanzas el ${res.minimo_aprobacion} %`;
    const detail = passed
      ? `Respondiste bien ${res.correctas} de ${res.total}.${res.es_final ? ' Tu constancia ya está lista.' : ''}`
      : `Respondiste bien ${res.correctas} de ${res.total}. Puedes volver a intentarlo cuando quieras; el siguiente examen tendrá preguntas diferentes.`;
    const parts = [h('div', { class: 'ruta-result-head' }, score, h('div', {}, h('h2', { text: title }), h('p', { text: detail })))];
    if (!passed && recomendaciones.length) {
      parts.push(h('div', { class: 'ruta-banner is-warning ruta-banner--stack' }, h('strong', { text: 'Te recomendamos repasar antes de volver a intentarlo' }), recommendationList(recomendaciones)));
    }
    const actions = h('div', { class: 'ruta-actions' });
    if (passed && res.es_final) {
      actions.append(h('button', { type: 'button', class: 'ruta-button ruta-button--accent', disabled: !(constancia || ruta.constancia), onclick: downloadCertificate }, 'Descargar constancia'));
    } else if (passed) {
      const nextMod = ruta.modulos[ruta.modulos.indexOf(mod) + 1];
      if (nextMod) actions.append(h('button', { type: 'button', class: 'ruta-button ruta-button--accent', onclick: () => { openModules.add(nextMod.id_modulo); go(nextMod.contenido.length ? { tipo: 'contenido', moduleId: nextMod.id_modulo, index: 0 } : { tipo: 'examen', idExamen: nextMod.examen?.id_examen }); } }, `Continuar al Módulo ${nextMod.numero}`));
      else if (ruta.examen_final) actions.append(h('button', { type: 'button', class: 'ruta-button ruta-button--accent', onclick: () => go({ tipo: 'examen', idExamen: ruta.examen_final.id_examen }) }, 'Ir al examen final'));
      if (!nextMod && !ruta.examen_final) parts.push(h('p', { class: 'ruta-notice', text: 'El examen final del curso está en preparación.' }));
    } else {
      const review = mod ? { tipo: 'contenido', moduleId: mod.id_modulo, index: 0 } : reviewTarget({ es_final: true });
      if (review && (mod ? mod.contenido.length : true)) actions.append(h('button', { type: 'button', class: 'ruta-button ruta-button--primary', onclick: () => go(review) }, res.es_final ? 'Repasar el curso' : 'Repasar el módulo'));
      actions.append(h('button', { type: 'button', class: 'ruta-button ruta-button--ghost', onclick: () => go({ tipo: 'examen', idExamen: res.id_examen }) }, 'Volver a intentarlo'));
    }
    parts.push(actions);
    stage(h('article', { class: 'ruta-card ruta-card--narrow' }, parts));
  }

  async function downloadCertificate() {
    if (!ruta?.constancia) return;
    try {
      const response = await request(`/constancias/mia/${ruta.constancia.id_constancia}/descargar`, 'GET', undefined, { raw: true, root: API_ROOT });
      const url = URL.createObjectURL(await response.blob());
      const link = h('a', { href: url, download: `constancia-${ruta.constancia.folio}.pdf` });
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (error) { UI.toast(error.message, 'error'); }
  }

  window.addEventListener('pagehide', () => cleanupStage());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && tracker) tracker.flush(true); });
  $('stage').tabIndex = -1;
  load();
})();
