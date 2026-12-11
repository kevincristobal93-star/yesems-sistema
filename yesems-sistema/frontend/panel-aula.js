/* Resumen del aula en Mi panel: avance por módulos y acceso al aula del curso.
   El estudio, los exámenes y la constancia viven en aula.html; el servidor decide el acceso. */
const PanelAula = (() => {
  'use strict';
  let section, content, renderVersion = 0, request;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function ensure() {
    if (section) return section;
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = './panel-aula.css?v=5'; document.head.append(css);
    section = element('section', 'panel-aula-section');
    section.id = 'mi-aula';
    section.setAttribute('aria-labelledby', 'mi-aula-title');
    const heading = element('div', 'panel-aula-heading');
    const copy = element('div');
    const title = element('h2', '', 'Mi aula'); title.id = 'mi-aula-title';
    copy.append(element('p', 'eyebrow', 'APRENDE A TU RITMO'), title,
      element('p', '', 'Avanza módulo por módulo: mira los videos, repasa el material y aprueba cada examen con 80 % o más.'));
    heading.append(copy, element('span', 'panel-aula-heading-note', 'Módulos → examen final → constancia'));
    content = element('div', 'panel-aula-courses');
    section.append(heading, content);
    document.querySelector('.welcome').after(section);
    return section;
  }
  function clear() {
    renderVersion++;
    if (content) content.replaceChildren();
  }
  function stateMessage(body, title, detail, className = '') {
    const box = element('div', `panel-aula-state ${className}`.trim());
    box.append(element('strong', '', title), element('p', '', detail));
    body.replaceChildren(box);
  }
  function showError(message) {
    clear();
    ensure();
    content.append(element('p', 'panel-aula-state', message));
  }
  function paid(item) {
    if (typeof item.progreso?.pago_completo === 'boolean') return item.progreso.pago_completo;
    if (item.monto_total != null && Number(item.monto_total) === 0) return true;
    return item.total_pagado != null && item.monto_total != null &&
      Number.isFinite(Number(item.total_pagado)) && Number(item.total_pagado) >= Number(item.monto_total);
  }
  function courseShell(item) {
    const board = element('article', 'panel-aula-course');
    board.dataset.enrollment = String(item.id_inscripcion);
    const heading = element('div', 'panel-aula-course-heading');
    const text = element('div');
    text.append(element('span', 'panel-aula-course-kicker', 'CURSO INSCRITO'), element('h3', '', item.curso_nombre || 'Mi curso'));
    const access = element('span', 'panel-aula-access', paid(item) && item.estado !== 'cancelada' ? 'Contenido disponible' : 'Acceso pendiente');
    heading.append(text, access);
    const body = element('div', 'panel-aula-course-body');
    board.append(heading, body);
    content.append(board);
    return board;
  }
  const STATE_TEXT = { aprobado: 'Aprobado', en_curso: 'En curso', bloqueado: 'Bloqueado' };
  // El siguiente paso que el alumno debe dar, en palabras simples.
  function nextStep(ruta) {
    if (ruta.constancia) return 'Terminaste el curso. Tu constancia está lista.';
    if (ruta.examen_en_curso) return 'Tienes un examen en curso. Entra al aula para terminarlo.';
    const current = ruta.modulos.find(m => m.estado === 'en_curso');
    if (current) {
      const pending = current.examen?.pendientes || 0;
      return pending ? `Módulo ${current.numero}: te ${pending === 1 ? 'falta 1 video' : `faltan ${pending} videos`} por ver.`
        : current.examen?.desbloqueado ? `Módulo ${current.numero}: ya puedes presentar el examen.` : `Continúa con el Módulo ${current.numero}.`;
    }
    if (ruta.examen_final?.desbloqueado) return 'Aprobaste todos los módulos. Ya puedes presentar el examen final.';
    if (!ruta.modulos.length) return 'El contenido de este curso se está preparando.';
    return 'Entra al aula para continuar.';
  }
  function renderCourse(board, ruta, enrollment) {
    const body = board.querySelector('.panel-aula-course-body');
    const progress = ruta.progreso || { completados: 0, total: 0, porcentaje: 0 };
    const summary = element('div', 'panel-aula-progress-summary');
    const head = element('div', 'panel-aula-progress-heading');
    head.append(element('span', 'panel-aula-progress-count', `${progress.completados} de ${progress.total} módulos aprobados`),
      element('strong', 'panel-aula-progress-percent', `${progress.porcentaje} %`));
    const track = element('div', 'panel-aula-track');
    track.setAttribute('role', 'progressbar'); track.setAttribute('aria-valuemin', '0'); track.setAttribute('aria-valuemax', '100');
    track.setAttribute('aria-valuenow', String(progress.porcentaje)); track.setAttribute('aria-label', 'Avance del curso');
    const fill = element('span'); fill.style.width = `${progress.porcentaje}%`; track.append(fill);
    summary.append(head, track, element('p', 'panel-aula-next', nextStep(ruta)));

    const list = element('ol', 'panel-aula-steps');
    for (const module of ruta.modulos) {
      const row = element('li', `panel-aula-step is-${module.estado}`);
      row.append(element('span', 'panel-aula-step-n', String(module.numero)), element('span', 'panel-aula-step-title', module.titulo),
        element('span', 'panel-aula-step-badge', STATE_TEXT[module.estado] || module.estado));
      list.append(row);
    }
    if (ruta.examen_final) {
      const row = element('li', `panel-aula-step is-${ruta.examen_final.aprobado ? 'aprobado' : ruta.examen_final.desbloqueado ? 'en_curso' : 'bloqueado'}`);
      row.append(element('span', 'panel-aula-step-n', 'F'), element('span', 'panel-aula-step-title', 'Examen final'),
        element('span', 'panel-aula-step-badge', ruta.examen_final.aprobado ? 'Aprobado' : ruta.examen_final.desbloqueado ? 'Disponible' : 'Bloqueado'));
      list.append(row);
    }

    const actions = element('div', 'panel-aula-actions');
    const open = element('a', 'panel-aula-open', ruta.constancia ? 'Ver el aula' : progress.completados || ruta.examen_en_curso ? 'Continuar en el aula' : 'Entrar al aula');
    open.href = `./aula.html?inscripcion=${encodeURIComponent(enrollment)}`;
    actions.append(open);
    if (ruta.constancia) actions.append(element('span', 'panel-aula-done', `Constancia emitida${ruta.constancia.folio ? ` · Folio ${ruta.constancia.folio}` : ''}`));
    body.replaceChildren(summary, ruta.modulos.length ? list : element('p', 'panel-aula-state', 'Aún no hay módulos publicados en este curso.'), actions);
  }
  function render(items, apiRequest) {
    ensure();
    clear();
    request = apiRequest;
    const version = renderVersion;
    if (!items.length) {
      stateMessage(content, 'Tu aula te espera', 'Cuando te inscribas en un curso, aquí verás su avance por módulos.');
      return;
    }
    for (const item of items) {
      const enrollment = Number(item.id_inscripcion);
      if (!Number.isSafeInteger(enrollment) || enrollment < 1) continue;
      const board = courseShell(item);
      const body = board.querySelector('.panel-aula-course-body');
      if (item.estado === 'cancelada') {
        stateMessage(body, 'Inscripción cancelada', 'Este curso ya no está disponible en tu aula.');
      } else if (!paid(item)) {
        stateMessage(body, 'Contenido pendiente de habilitar', 'Cuando el pago completo quede aprobado, podrás entrar al aula y comenzar los módulos.', 'is-locked');
      } else {
        stateMessage(body, 'Consultando tu avance…', 'Un momento, por favor.');
        request(`/aula/mia/${enrollment}`).then(ruta => {
          if (renderVersion !== version || !board.isConnected) return;
          renderCourse(board, ruta, enrollment);
        }).catch(error => {
          if (renderVersion !== version || !board.isConnected) return;
          stateMessage(body, 'No se pudo mostrar este curso', error.message || 'Intenta actualizar el panel.');
        });
      }
    }
  }
  return { render, clear, showError };
})();
