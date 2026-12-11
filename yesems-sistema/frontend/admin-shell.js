/* Bandeja de pendientes del Resumen y contadores del menú.
   Reúne en un solo lugar lo que requiere acción del administrador, ordenado por urgencia. */
(() => {
  'use strict';
  const API = 'https://yesems-sistema-1.onrender.com/api';
  const token = localStorage.getItem('yesems_admin_token');
  const metrics = document.querySelector('main .metrics');
  if (!token || !metrics) return;

  const DAY = 86400000;
  const MP_REVIEW = new Set(['amount_mismatch', 'approved_review_required']);
  const ICONS = {
    payment: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
    alert: '<path d="M12 3 2 20h20L12 3Z"/><path d="M12 10v4M12 17h.01"/>',
    certificate: '<circle cx="12" cy="9" r="6"/><path d="m9 14-2 7 5-3 5 3-2-7"/>',
    course: '<path d="M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4V4Z"/><path d="M8 9h8M8 13h5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    done: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  };
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = ICONS[name]; // Plantillas fijas de este archivo.
    return svg;
  }
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const ageText = days => days < 1 ? 'hoy' : days < 2 ? 'desde ayer' : `desde hace ${Math.floor(days)} días`;

  // ----- Estructura
  const section = el('section', 'admin-inbox');
  section.id = 'bandeja';
  section.setAttribute('aria-labelledby', 'inbox-title');
  const head = el('div', 'admin-inbox-head');
  const title = el('h2', '', 'Pendientes'); title.id = 'inbox-title';
  const counter = el('span', 'admin-inbox-count', '…');
  head.append(title, counter);
  const list = el('ol', 'admin-inbox-list');
  list.setAttribute('aria-live', 'polite');
  section.append(head, list);
  metrics.after(section);

  async function get(path) {
    const response = await fetch(API + path, { cache: 'no-store', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60000) });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) throw Error(data?.mensaje || 'No se pudo consultar.');
    return data;
  }

  // Cada tarea: urgencia, texto claro y el botón que lleva a resolverla.
  function buildTasks({ pagos, constancias, cursos, inscripciones }) {
    const now = Date.now();
    const tasks = [];
    const review = pagos.filter(p => p.metodo_pago === 'mercado_pago' && MP_REVIEW.has(p.mp_status));
    if (review.length) tasks.push({ tone: 'urgent', icon: 'alert', title: `${plural(review.length, 'pago de Mercado Pago requiere', 'pagos de Mercado Pago requieren')} revisión`,
      detail: 'El monto no coincide o se pagó de más. Revísalo en tu cuenta de Mercado Pago antes de confirmar la inscripción.', action: 'Revisar pagos', href: '#pagos' });
    const manual = pagos.filter(p => p.metodo_pago !== 'mercado_pago');
    if (manual.length) {
      const oldest = Math.max(...manual.map(p => (now - new Date(p.fecha_pago).getTime()) / DAY));
      tasks.push({ tone: oldest >= 2 ? 'urgent' : 'normal', icon: 'payment', title: `${plural(manual.length, 'comprobante', 'comprobantes')} de pago por validar`,
        detail: `El más antiguo espera ${ageText(oldest)}. El alumno no entra al aula hasta que lo apruebes.`, action: 'Validar pagos', href: '#pagos' });
    }
    const certs = constancias.filter(c => c.estado === 'pendiente');
    if (certs.length) tasks.push({ tone: 'normal', icon: 'certificate', title: `${plural(certs.length, 'constancia', 'constancias')} por autorizar`,
      detail: 'Solicitudes de alumnos que concluyeron su curso.', action: 'Ver constancias', href: '#constancias' });
    const pendingIds = new Set(pagos.map(p => Number(p.id_inscripcion)));
    const unpaid = inscripciones.filter(i => i.estado === 'pendiente' && !pendingIds.has(Number(i.id_inscripcion)) && (now - new Date(i.fecha_inscripcion).getTime()) / DAY >= 7);
    if (unpaid.length) tasks.push({ tone: 'info', icon: 'clock', title: `${plural(unpaid.length, 'inscripción lleva', 'inscripciones llevan')} más de 7 días sin pago`,
      detail: 'Puedes contactar a esos docentes para recordarles su pago.', action: 'Ver inscripciones', href: '#inscripciones' });
    for (const course of cursos.filter(c => c.activo)) {
      const step = !Number(course.modulos) ? 'aún no tiene módulos' : !Number(course.publicados) ? 'tiene módulos sin publicar' : !course.examen_publicado ? 'no tiene examen final publicado' : null;
      if (step) tasks.push({ tone: 'info', icon: 'course', title: `«${course.nombre}» ${step}`, detail: 'Sin esto el alumno no puede terminar el curso ni obtener su constancia.',
        action: 'Abrir constructor', href: `./admin-aula.html?curso=${encodeURIComponent(course.id_curso)}`, group: 'course' });
    }
    return tasks;
  }

  function render(tasks) {
    const order = { urgent: 0, normal: 1, info: 2 };
    tasks.sort((a, b) => order[a.tone] - order[b.tone]);
    // Los cursos sin terminar se agrupan para no inundar la bandeja.
    const courseTasks = tasks.filter(t => t.group === 'course');
    const shown = tasks.filter(t => t.group !== 'course');
    if (courseTasks.length > 2) shown.push({ tone: 'info', icon: 'course', title: `${courseTasks.length} cursos activos sin aula lista`,
      detail: courseTasks.slice(0, 3).map(t => t.title.replace(/^«(.*)».*$/, '$1')).join(', ') + (courseTasks.length > 3 ? '…' : '.'), action: 'Ver aula virtual', href: '#aula-prioridad' });
    else shown.push(...courseTasks);
    counter.textContent = shown.length ? plural(shown.length, 'pendiente', 'pendientes') : 'Al día';
    counter.classList.toggle('is-clear', !shown.length);
    if (!shown.length) {
      const done = el('li', 'admin-inbox-item is-done');
      const badge = el('span', 'admin-inbox-icon'); badge.append(icon('done'));
      const copy = el('div', 'admin-inbox-copy');
      copy.append(el('strong', '', 'Todo al día'), el('p', '', 'No hay pagos, constancias ni cursos esperando tu atención.'));
      done.append(badge, copy);
      list.replaceChildren(done);
      return;
    }
    list.replaceChildren(...shown.map(task => {
      const item = el('li', `admin-inbox-item is-${task.tone}`);
      const badge = el('span', 'admin-inbox-icon'); badge.append(icon(task.icon));
      const copy = el('div', 'admin-inbox-copy');
      const heading = el('strong', '', task.title);
      if (task.tone === 'urgent') heading.prepend(el('span', 'admin-inbox-flag', 'Urgente'));
      copy.append(heading, el('p', '', task.detail));
      const link = el('a', 'admin-inbox-action', task.action); link.href = task.href;
      item.append(badge, copy, link);
      return item;
    }));
  }

  // Contadores junto a cada opción del menú (el menú se arma después, así que se buscan al actualizar).
  function setBadge(view, value) {
    const link = [...document.querySelectorAll('#admin-menu nav a')].find(a => {
      const href = a.getAttribute('href') || '';
      return href === `#${view}` || new URL(href, location.href).searchParams.get('vista') === view;
    });
    if (!link) return;
    let badge = link.querySelector('.nav-badge');
    if (!value) { badge?.remove(); return; }
    if (!badge) { badge = el('span', 'nav-badge'); link.append(badge); }
    badge.textContent = value > 99 ? '99+' : String(value);
    badge.setAttribute('aria-label', `${value} pendientes`);
  }

  let running = null, last = null;
  async function refresh() {
    if (running) return running;
    const stamp = document.querySelector('#inbox-updated');
    running = (async () => {
      try {
        const [pagos, constancias, cursos, inscripciones] = await Promise.all([
          get('/administradores/pagos-pendientes').then(d => d.pagos || []),
          get('/constancias').then(d => d.constancias || []),
          get('/aula/admin/cursos').then(d => d.cursos || []).catch(() => []),
          get('/inscripciones').then(d => d.inscripciones || []),
        ]);
        render(buildTasks({ pagos, constancias, cursos, inscripciones }));
        setBadge('pagos', pagos.length);
        setBadge('constancias', constancias.filter(c => c.estado === 'pendiente').length);
        last = new Date();
        if (stamp) stamp.textContent = `Actualizado a las ${last.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}`;
      } catch (error) {
        counter.textContent = 'Sin datos';
        list.replaceChildren(Object.assign(el('li', 'admin-inbox-item is-error'), { textContent: `No se pudieron revisar los pendientes: ${error.message}` }));
        if (stamp) stamp.textContent = 'No se pudo actualizar';
      } finally { running = null; }
    })();
    return running;
  }

  document.querySelector('#inbox-refresh')?.addEventListener('click', refresh);
  // Al aprobar o cancelar algo en las tablas, la bandeja y los contadores se ponen al día solos.
  let timer;
  const observer = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(refresh, 900); });
  for (const id of ['payment-table', 'certificate-table', 'inscription-table']) {
    const node = document.getElementById(id);
    if (node) observer.observe(node, { childList: true });
  }
  setInterval(() => { if (document.visibilityState === 'visible' && (!last || Date.now() - last > 110000)) refresh(); }, 120000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && last && Date.now() - last > 60000) refresh(); });

  // Acciones rápidas en la barra superior.
  const actions = document.querySelector('.admin-topbar .topbar-actions');
  if (actions) {
    const quick = el('div', 'topbar-quick');
    const builder = el('a', 'topbar-quick-link', 'Constructor de cursos'); builder.href = './admin-aula.html';
    const course = el('button', 'topbar-quick-button', '+ Nuevo curso'); course.type = 'button';
    course.addEventListener('click', () => document.querySelector('#new-course-button')?.click());
    quick.append(builder, course);
    actions.prepend(quick);
  }

  refresh();
})();
