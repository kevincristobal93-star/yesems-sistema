const API_URL = 'https://yesems-sistema-1.onrender.com/api';
const token = localStorage.getItem('yesems_admin_token');
let admin = null;
try { admin = JSON.parse(localStorage.getItem('yesems_administrador') || 'null'); } catch { /* Se pedirá iniciar sesión de nuevo. */ }
const message = document.querySelector('#dashboard-message');
const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const menuButton = document.querySelector('#menu-button');
const closeMenuButton = document.querySelector('#close-menu-button');
const drawer = document.querySelector('#admin-menu');
const overlay = document.querySelector('#menu-overlay');
const coursesMessage = document.querySelector('#courses-message');
const coursesList = document.querySelector('#courses-admin-list');
const courseDialog = document.querySelector('#course-dialog');
const courseForm = document.querySelector('#course-form');
const courseFormMessage = document.querySelector('#course-form-message');
let adminCourses = [];
let categories = [];
const availabilityMessage = document.querySelector('#availability-message');
const availabilityList = document.querySelector('#availability-list');
const availabilityDialog = document.querySelector('#availability-dialog');
const availabilityForm = document.querySelector('#availability-form');
const availabilityFormMessage = document.querySelector('#availability-form-message');
let availabilities = [];
let reportsLoading = false;

function toggleMenu(open) {
  drawer.classList.toggle('open', open);
  drawer.setAttribute('aria-hidden', String(!open));
  menuButton.setAttribute('aria-expanded', String(open));
  overlay.hidden = !open;
  document.body.classList.toggle('menu-open', open);
}
menuButton.addEventListener('click', () => toggleMenu(true));
closeMenuButton.addEventListener('click', () => toggleMenu(false));
overlay.addEventListener('click', () => toggleMenu(false));
drawer.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => toggleMenu(false)));

function setupPanelMotion() {
  document.body.classList.add('motion-ready');
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08 });
  document.querySelectorAll('.metrics, .reports-section, .data-section').forEach((section) => revealObserver.observe(section));

  // La selección del menú depende de la vista, no de la posición de scroll.
}

if (!token || !admin) {
  window.location.replace('./admin-login.html');
} else {
  setupPanelMotion();
  document.querySelector('#admin-name').textContent = admin.nombre;
  document.querySelector('#current-date').textContent = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  document.querySelector('#footer-year').textContent = new Date().getFullYear();
  loadDashboard();
  loadPendingPayments();
  loadReports();
  loadCourseManagement();
  loadAvailabilityManagement();
  loadCertificates();
}

const STATE_LABELS = { pendiente: 'Pendiente', confirmada: 'Confirmada', completada: 'Completada', cancelada: 'Cancelada', autorizada: 'Autorizada', rechazada: 'Rechazada', completado: 'Completado', cancelado: 'Cancelado' };
const METHOD_LABELS = { efectivo: 'Efectivo', transferencia: 'Transferencia', mercado_pago: 'Mercado Pago' };
const label = (map, value) => map[value] || String(value || '—');
// Estados de Mercado Pago que el sistema no puede resolver solo.
const MP_REVIEW = new Set(['amount_mismatch', 'approved_review_required']);
const MP_STATUS = { preparing: 'preparando el checkout', pending: 'el alumno aún no paga', in_process: 'pago en proceso (por ejemplo OXXO)', amount_mismatch: 'el monto o la moneda no coinciden', approved_review_required: 'aprobado, pero supera lo que se debía' };

function escapeHtml(value = '') {
  return String(value).replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[character]));
}

function renderCategoryOptions(selectedId = '') {
  const select = document.querySelector('#course-category');
  select.innerHTML = '<option value="">Selecciona una categoría</option>' + categories.map((category) => `<option value="${category.id_categoria}" ${String(category.id_categoria) === String(selectedId) ? 'selected' : ''}>${escapeHtml(category.nombre)}</option>`).join('');
}

async function loadCourseManagement() {
  try {
    const [coursesData, categoriesData] = await Promise.all([request('/cursos'), request('/categorias')]);
    adminCourses = coursesData.cursos || [];
    categories = categoriesData.categorias || [];
    coursesMessage.hidden = true;
    coursesList.innerHTML = adminCourses.length ? adminCourses.map((course) => `<article class="course-admin-card"><div><h3>${escapeHtml(course.nombre)}</h3><p>${escapeHtml(course.descripcion || 'Sin descripción disponible.')}</p></div><div class="course-admin-meta"><span>${escapeHtml(course.categoria || 'Sin categoría')}</span><span>${Number(course.duracion_horas)} horas</span><span>${Number(course.cupo)} lugares</span><span>${course.oferta_provisional ? 'Propuesta · Costo por confirmar' : money.format(Number(course.precio || 0))}</span></div><div class="course-admin-actions"><a class="course-admin-aula" href="./admin-aula.html?curso=${course.id_curso}">Contenido del aula</a><button type="button" data-edit-course="${course.id_curso}">Editar</button><button type="button" data-delete-course="${course.id_curso}">Desactivar</button></div></article>`).join('') : '<p class="empty-state">Aún no hay cursos activos. Crea el primero para mostrarlo en el catálogo público.</p>';
  } catch (error) {
    coursesMessage.hidden = false;
    coursesMessage.textContent = error.message;
  }
}

function openCourseDialog(course = null) {
  courseForm.reset();
  courseFormMessage.textContent = '';
  document.querySelector('#course-id').value = course?.id_curso || '';
  document.querySelector('#course-dialog-label').textContent = course ? 'Editar oferta' : 'Nueva oferta';
  document.querySelector('#course-dialog-title').textContent = course ? 'Actualizar curso' : 'Crear curso';
  document.querySelector('#save-course-button').textContent = course ? 'Guardar cambios' : 'Guardar curso';
  document.querySelector('#course-name').value = course?.nombre || '';
  document.querySelector('#course-duration').value = course?.duracion_horas || '';
  document.querySelector('#course-capacity').value = course?.cupo || '';
  document.querySelector('#course-price').value = course?.precio || 0;
  document.querySelector('#course-description').value = course?.descripcion || '';
  document.querySelector('#course-provisional').checked = course?.oferta_provisional === true;
  renderCategoryOptions(course?.id_categoria);
  courseDialog.showModal();
}

function availabilityText(availability) {
  const mode = { en_linea: 'En línea', presencial: 'Presencial', hibrida: 'Híbrida', por_definir: 'Por definir' }[availability.modalidad] || 'Por definir';
  const dates = [availability.fecha_inicio && `Inicio: ${new Date(`${availability.fecha_inicio}T00:00:00`).toLocaleDateString('es-MX')}`, availability.fecha_fin && `Término: ${new Date(`${availability.fecha_fin}T00:00:00`).toLocaleDateString('es-MX')}`].filter(Boolean);
  const time = availability.hora_inicio && availability.hora_fin ? `${availability.hora_inicio.slice(0, 5)} – ${availability.hora_fin.slice(0, 5)}` : 'Horario por confirmar';
  return { mode, dates, time };
}

function renderAvailabilityCourseOptions(selectedId = '') {
  const select = document.querySelector('#availability-course');
  select.innerHTML = '<option value="">Selecciona un curso</option>' + adminCourses.map((course) => `<option value="${course.id_curso}" ${String(course.id_curso) === String(selectedId) ? 'selected' : ''}>${escapeHtml(course.nombre)}</option>`).join('');
}

async function loadAvailabilityManagement() {
  try {
    const data = await request('/horarios');
    availabilities = data.horarios || [];
    availabilityMessage.hidden = true;
    availabilityList.innerHTML = availabilities.length ? availabilities.map((availability) => {
      const info = availabilityText(availability);
      const details = [availability.dia_semana, info.time, ...info.dates, availability.informacion_adicional].filter(Boolean).map(escapeHtml).join(' · ');
      return `<article class="availability-card"><div><h4>${escapeHtml(availability.curso_nombre || 'Curso')}</h4><p>${details || 'Disponibilidad por confirmar.'}${availability.notas ? `<br>${escapeHtml(availability.notas)}` : ''}</p><div class="availability-tags"><span>${info.mode}</span>${availability.enlace ? '<span>Enlace configurado</span>' : ''}</div></div><div class="availability-actions"><button type="button" data-edit-availability="${availability.id_horario}">Editar</button><button type="button" data-delete-availability="${availability.id_horario}">Eliminar</button></div></article>`;
    }).join('') : '<p class="empty-state">Aún no se ha definido disponibilidad. Puedes crear una y comunicar los detalles al docente.</p>';
  } catch (error) {
    availabilityMessage.hidden = false;
    availabilityMessage.textContent = error.message;
  }
}

function openAvailabilityDialog(availability = null, courseId = '') {
  availabilityForm.reset();
  availabilityFormMessage.textContent = '';
  document.querySelector('#availability-id').value = availability?.id_horario || '';
  document.querySelector('#availability-dialog-label').textContent = availability ? 'Editar disponibilidad' : 'Nueva disponibilidad';
  document.querySelector('#availability-dialog-title').textContent = availability ? 'Actualizar servicio' : 'Configurar servicio';
  document.querySelector('#save-availability-button').textContent = availability ? 'Guardar cambios' : 'Guardar disponibilidad';
  renderAvailabilityCourseOptions(availability?.id_curso || courseId);
  document.querySelector('#availability-mode').value = availability?.modalidad || 'por_definir';
  document.querySelector('#availability-day').value = availability?.dia_semana || '';
  document.querySelector('#availability-details').value = availability?.informacion_adicional || '';
  document.querySelector('#availability-start-date').value = availability?.fecha_inicio ? String(availability.fecha_inicio).slice(0, 10) : '';
  document.querySelector('#availability-end-date').value = availability?.fecha_fin ? String(availability.fecha_fin).slice(0, 10) : '';
  document.querySelector('#availability-start-time').value = availability?.hora_inicio ? String(availability.hora_inicio).slice(0, 5) : '';
  document.querySelector('#availability-end-time').value = availability?.hora_fin ? String(availability.hora_fin).slice(0, 5) : '';
  document.querySelector('#availability-link').value = availability?.enlace || '';
  document.querySelector('#availability-notes').value = availability?.notas || '';
  availabilityDialog.showModal();
}

document.querySelector('#new-course-button').addEventListener('click', () => openCourseDialog());
document.querySelectorAll('[data-close-course-dialog]').forEach((button) => button.addEventListener('click', () => courseDialog.close()));
document.querySelector('#new-availability-button').addEventListener('click', () => openAvailabilityDialog());
document.querySelectorAll('[data-close-availability-dialog]').forEach((button) => button.addEventListener('click', () => availabilityDialog.close()));

coursesList.addEventListener('click', async (event) => {
  const editButton = event.target.closest('[data-edit-course]');
  const deleteButton = event.target.closest('[data-delete-course]');
  if (editButton) {
    openCourseDialog(adminCourses.find((course) => String(course.id_curso) === editButton.dataset.editCourse));
    return;
  }
  if (!deleteButton || !await UI.confirm({ title: '¿Desactivar este curso?', message: 'Dejará de mostrarse al público, sin borrar sus inscripciones.', confirmText: 'Desactivar curso', danger: true })) return;
  deleteButton.disabled = true;
  try {
    await request(`/cursos/${deleteButton.dataset.deleteCourse}`, { method: 'DELETE' });
    await loadCourseManagement();
    loadDashboard();
    document.dispatchEvent(new Event('yesems:admin-data-changed'));
    UI.toast('Curso desactivado.', 'success');
  } catch (error) {
    deleteButton.disabled = false;
    UI.toast(error.message, 'error');
  }
});

availabilityList.addEventListener('click', async (event) => {
  const editButton = event.target.closest('[data-edit-availability]');
  const deleteButton = event.target.closest('[data-delete-availability]');
  if (editButton) {
    openAvailabilityDialog(availabilities.find((availability) => String(availability.id_horario) === editButton.dataset.editAvailability));
    return;
  }
  if (!deleteButton || !await UI.confirm({ title: '¿Eliminar esta disponibilidad?', message: 'Si tiene inscripciones asociadas, el sistema la conservará para proteger el historial.', confirmText: 'Eliminar', danger: true })) return;
  deleteButton.disabled = true;
  try {
    await request(`/horarios/${deleteButton.dataset.deleteAvailability}`, { method: 'DELETE' });
    await loadAvailabilityManagement();
    UI.toast('Disponibilidad eliminada.', 'success');
  } catch (error) {
    deleteButton.disabled = false;
    UI.toast(error.message, 'error');
  }
});

availabilityForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const id = document.querySelector('#availability-id').value;
  const saveButton = document.querySelector('#save-availability-button');
  const valueOrNull = (selector) => document.querySelector(selector).value.trim() || null;
  const payload = {
    id_curso: Number(document.querySelector('#availability-course').value),
    modalidad: document.querySelector('#availability-mode').value,
    dia_semana: valueOrNull('#availability-day'),
    informacion_adicional: valueOrNull('#availability-details'),
    fecha_inicio: valueOrNull('#availability-start-date'),
    fecha_fin: valueOrNull('#availability-end-date'),
    hora_inicio: valueOrNull('#availability-start-time'),
    hora_fin: valueOrNull('#availability-end-time'),
    enlace: valueOrNull('#availability-link'),
    notas: valueOrNull('#availability-notes'),
  };
  saveButton.disabled = true;
  availabilityFormMessage.textContent = '';
  try {
    await request(`/horarios${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    availabilityDialog.close();
    await loadAvailabilityManagement();
  } catch (error) {
    availabilityFormMessage.textContent = error.message;
  } finally {
    saveButton.disabled = false;
  }
});

courseForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const id = document.querySelector('#course-id').value;
  const saveButton = document.querySelector('#save-course-button');
  const payload = {
    id_categoria: Number(document.querySelector('#course-category').value),
    nombre: document.querySelector('#course-name').value.trim(),
    descripcion: document.querySelector('#course-description').value.trim(),
    duracion_horas: Number(document.querySelector('#course-duration').value),
    cupo: Number(document.querySelector('#course-capacity').value),
    precio: Number(document.querySelector('#course-price').value),
    oferta_provisional: document.querySelector('#course-provisional').checked
  };
  const previous = adminCourses.find((course) => String(course.id_curso) === id);
  if (previous?.oferta_provisional && !payload.oferta_provisional && !await UI.confirm({ title: '¿Confirmar la oferta y abrir inscripciones?', message: `El precio será de ${money.format(payload.precio)}. Revisa también descripción, cupo y duración.`, confirmText: 'Abrir inscripciones' })) return;
  saveButton.disabled = true;
  courseFormMessage.textContent = '';
  try {
    await request(`/cursos${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    courseDialog.close();
    await loadCourseManagement();
    loadDashboard();
    document.dispatchEvent(new Event('yesems:admin-data-changed'));
  } catch (error) {
    courseFormMessage.textContent = error.message;
  } finally {
    saveButton.disabled = false;
  }
});

document.querySelector('#refresh-reports').addEventListener('click', loadReports);
document.addEventListener('yesems:admin-data-changed', loadReports);
async function loadReports() {
  if (reportsLoading) return;
  reportsLoading = true;
  const refresh = document.querySelector('#refresh-reports');
  const notice = document.querySelector('#reports-message');
  refresh.disabled = true;
  document.querySelector('#reportes').setAttribute('aria-busy', 'true');
  notice.hidden = false;
  notice.textContent = 'Consultando indicadores…';
  try {
    const data = await request('/administradores/reportes');
    const report = data.reportes;
    document.querySelector('#report-active-enrollments').textContent = report.generales.inscripciones_activas;
    document.querySelector('#report-confirmed-income').textContent = money.format(Number(report.generales.ingresos_confirmados));
    document.querySelector('#report-pending-income').textContent = money.format(Number(report.generales.ingresos_pendientes));
    const courses = report.por_curso || [];
    document.querySelector('#course-report').innerHTML = AdminReportView.courses(courses);
    document.querySelector('#report-course-count').textContent = `${courses.length} ${courses.length === 1 ? 'curso' : 'cursos'}`;
    const months = report.por_mes || [];
    document.querySelector('#month-report').innerHTML = AdminReportView.months(months);
    document.querySelector('#report-period-total').textContent = `${months.reduce((sum, item) => sum + AdminReportView.count(item.inscripciones), 0)} en el periodo`;
    document.querySelector('#reports-updated').textContent = `Actualizado a las ${new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}`;
    notice.hidden = true;
  } catch (error) {
    notice.textContent = 'No se pudieron actualizar los indicadores. Pulsa Actualizar para reintentar.';
    document.querySelector('#reports-updated').textContent = 'Actualización pendiente';
    ['#report-active-enrollments', '#report-confirmed-income', '#report-pending-income', '#report-course-count', '#report-period-total'].forEach((selector) => { document.querySelector(selector).textContent = '—'; });
    document.querySelector('#course-report').textContent = 'Datos no disponibles.';
    document.querySelector('#month-report').textContent = 'Datos no disponibles.';
  } finally {
    reportsLoading = false;
    refresh.disabled = false;
    document.querySelector('#reportes').setAttribute('aria-busy', 'false');
  }
}

async function request(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, { signal: AbortSignal.timeout(75000), ...options, headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) } });
  if (response.status === 401) {
    localStorage.removeItem('yesems_admin_token');
    localStorage.removeItem('yesems_administrador');
    window.location.replace('./admin-login.html');
    throw new Error('La sesión administrativa venció o ya no es válida. Inicia sesión de nuevo.');
  }
  let data;
  try { data = await response.json(); }
  catch { throw new Error('El servidor no pudo responder. Intenta nuevamente en unos momentos.'); }
  if (!response.ok || !data?.ok) throw Object.assign(new Error(data?.mensaje || data?.error || 'No se pudo completar la operación.'), { status: response.status });
  return data;
}

async function loadDashboard() {
  try {
    const [data, enrollmentData] = await Promise.all([request('/administradores/resumen'), request('/inscripciones')]);
    document.querySelector('#metric-courses').textContent = data.metricas.cursos;
    document.querySelector('#metric-students').textContent = data.metricas.alumnos;
    document.querySelector('#metric-payments').textContent = data.metricas.pagos_pendientes;
    document.querySelector('#metric-certificates').textContent = data.metricas.constancias_pendientes;
    message.hidden = true;
    const rows = enrollmentData.inscripciones || [];
    document.querySelector('#inscription-table').innerHTML = rows.length ? rows.map((item) => `<tr><td>${escapeHtml(item.usuario_nombre)} ${escapeHtml(item.usuario_apellido)}</td><td>${escapeHtml(item.curso_nombre)}</td><td>${new Date(item.fecha_inscripcion).toLocaleDateString('es-MX')}</td><td>${money.format(Number(item.monto_total))}</td><td><span class="badge badge--${['confirmada', 'completada'].includes(item.estado) ? 'success' : item.estado === 'cancelada' ? 'danger' : 'warning'}">${escapeHtml(label(STATE_LABELS, item.estado))}</span></td><td>${!['cancelada', 'completada'].includes(item.estado) ? `<button class="table-action cancel is-quiet" data-cancel-inscription="${item.id_inscripcion}">Cancelar inscripción</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="6">Aún no hay inscripciones.</td></tr>';
    ListFilters.attach(document.querySelector('#inscription-table'), rows, {map:(item)=>({search:[item.usuario_nombre,item.usuario_apellido,item.curso_nombre,item.alumno_folio,item.alumno_email,item.folio,item.referencia,item.id_inscripcion].filter(Boolean).join(' '),course:item.curso_nombre||'',state:item.estado||'pendiente',method:item.metodo_pago||'',date:String(item.fecha_inscripcion||item.fecha_pago||item.fecha_emision||'').slice(0,10)})});
  } catch (error) { message.hidden = false; message.textContent = error.message; }
}

async function loadPendingPayments() {
  const paymentMessage = document.querySelector('#payments-message');
  try {
    const data = await request('/administradores/pagos-pendientes');
    const payments = data.pagos || [];
    document.querySelector('#pending-payment-count').textContent = `${payments.length} pendientes`;
    paymentMessage.hidden = true;
    document.querySelector('#payment-table').innerHTML = payments.length ? payments.map((payment) => {
      const onlinePayment = payment.metodo_pago === 'mercado_pago';
      const review = onlinePayment && MP_REVIEW.has(payment.mp_status);
      const details = onlinePayment
        ? (review
          ? `<span class="badge badge--danger">Requiere revisión</span><br><small>Mercado Pago: ${escapeHtml(MP_STATUS[payment.mp_status])}. Búscalo en tu cuenta de Mercado Pago con el pago n.º ${escapeHtml(payment.mp_payment_id || '—')} antes de decidir.</small>`
          : `<small>Mercado Pago: ${escapeHtml(MP_STATUS[payment.mp_status] || 'en proceso')}. Se confirma solo cuando Mercado Pago avisa.</small>`)
        : `<small>${escapeHtml(payment.referencia || 'Sin referencia')}</small>${payment.comprobante_url ? `<br><button class="receipt-button" data-payment-receipt="${payment.id_pago}">Ver comprobante</button>` : '<br><small>Sin archivo adjunto</small>'}`;
      const actions = onlinePayment
        ? (review ? '<small>Revisión manual en Mercado Pago</small>' : '<small>Automático</small>')
        : `<button class="table-action approve" data-payment="${payment.id_pago}" data-state="completado">Aprobar</button><button class="table-action cancel" data-payment="${payment.id_pago}" data-state="cancelado">Cancelar</button>`;
      return `<tr${review ? ' class="needs-review"' : ''}><td>${escapeHtml(payment.usuario_nombre)} ${escapeHtml(payment.usuario_apellido)}<br><small>${escapeHtml(payment.folio || '')}</small></td><td>${escapeHtml(payment.curso_nombre)}</td><td>${money.format(Number(payment.monto))}</td><td><strong>${escapeHtml(label(METHOD_LABELS, payment.metodo_pago))}</strong><br>${details}</td><td>${new Date(payment.fecha_pago).toLocaleDateString('es-MX')}</td><td class="action-group">${actions}</td></tr>`;
    }).join('') : '<tr><td colspan="6">No hay pagos pendientes de validación.</td></tr>';
    ListFilters.attach(document.querySelector('#payment-table'), payments, {method:true,map:(item)=>({search:[item.usuario_nombre,item.usuario_apellido,item.curso_nombre,item.alumno_folio,item.alumno_email,item.folio,item.referencia,item.id_inscripcion].filter(Boolean).join(' '),course:item.curso_nombre||'',state:item.estado||'pendiente',method:item.metodo_pago||'',date:String(item.fecha_inscripcion||item.fecha_pago||item.fecha_emision||'').slice(0,10)})});
  } catch (error) { paymentMessage.textContent = error.message; }
}

async function loadCertificates() {
  const certificatesMessage = document.querySelector('#certificates-message');
  try {
    const data = await request('/constancias');
    const certificates = data.constancias || [];
    const pending = certificates.filter((item) => item.estado === 'pendiente').length;
    document.querySelector('#pending-certificate-count').textContent = `${pending} pendientes`;
    document.querySelector('#certificate-guide-text').innerHTML = pending
      ? `<strong>${pending} solicitud${pending === 1 ? '' : 'es'} lista${pending === 1 ? '' : 's'}</strong> para revisión. Usa <strong>Autorizar y generar PDF</strong> para emitir la constancia.`
      : 'No hay solicitudes pendientes por autorizar. Las constancias autorizadas se pueden descargar desde esta tabla.';
    certificatesMessage.hidden = true;
    document.querySelector('#certificate-table').innerHTML = certificates.length ? certificates.map((item) => `<tr><td>${escapeHtml(item.usuario_nombre)} ${escapeHtml(item.usuario_apellido)}</td><td>${escapeHtml(item.curso_nombre)}</td><td>${escapeHtml(item.folio)}</td><td>${new Date(item.fecha_emision).toLocaleDateString('es-MX')}</td><td><span class="badge badge--${item.estado === 'autorizada' ? 'success' : item.estado === 'rechazada' ? 'danger' : 'warning'} certificate-status ${item.estado === 'autorizada' ? 'authorized' : item.estado === 'rechazada' ? 'rejected' : ''}">${escapeHtml(label(STATE_LABELS, item.estado))}</span></td><td class="action-group">${item.estado === 'pendiente' ? `<button class="table-action approve certificate-approve" data-certificate="${item.id_constancia}" data-certificate-action="autorizar">Autorizar y generar PDF</button><button class="table-action cancel" data-certificate="${item.id_constancia}" data-certificate-action="rechazar">Rechazar</button>` : item.estado === 'autorizada' ? `<a class="table-action certificate-download" href="${API_URL}/constancias/${item.id_constancia}/descargar" data-certificate-download="${item.id_constancia}">Descargar PDF</a>` : '<span>Sin acciones</span>'}</td></tr>`).join('') : '<tr><td colspan="6">No hay solicitudes de constancia.</td></tr>';
    ListFilters.attach(document.querySelector('#certificate-table'), certificates, {map:(item)=>({search:[item.usuario_nombre,item.usuario_apellido,item.curso_nombre,item.alumno_folio,item.alumno_email,item.folio,item.referencia,item.id_inscripcion].filter(Boolean).join(' '),course:item.curso_nombre||'',state:item.estado||'pendiente',method:item.metodo_pago||'',date:String(item.fecha_inscripcion||item.fecha_pago||item.fecha_emision||'').slice(0,10)})});
  } catch (error) {
    certificatesMessage.hidden = false;
    certificatesMessage.textContent = error.message;
  }
}

document.querySelector('#payment-table').addEventListener('click', async (event) => {
  const receiptButton = event.target.closest('[data-payment-receipt]');
  if (receiptButton) {
    try {
      const response = await fetch(`${API_URL}/administradores/pagos/${receiptButton.dataset.paymentReceipt}/comprobante`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) { const data = await response.json(); throw new Error(data.mensaje || 'No se pudo abrir el comprobante.'); }
      const receiptUrl = URL.createObjectURL(await response.blob());
      window.open(receiptUrl, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(receiptUrl), 60000);
    } catch (error) { UI.toast(error.message, 'error'); }
    return;
  }
  const button = event.target.closest('[data-payment]');
  if (!button) return;
  const approving = button.dataset.state === 'completado';
  const confirmed = await UI.confirm(approving
    ? { title: '¿Validar este pago?', message: '¿Revisaste el comprobante y cotejaste el monto con el pago recibido en YES EMS? Confirma solo si ambos coinciden.', confirmText: 'Validar pago' }
    : { title: '¿Cancelar este pago?', message: 'Informa al docente qué debe corregir.', confirmText: 'Cancelar pago', cancelText: 'Volver', danger: true });
  if (!confirmed) return;
  button.disabled = true;
  try {
    await request(`/administradores/pagos/${button.dataset.payment}/validar`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ estado: button.dataset.state }) });
    loadDashboard(); loadPendingPayments();
    document.dispatchEvent(new Event('yesems:admin-data-changed'));
    UI.toast(approving ? 'Pago validado.' : 'Pago cancelado.', 'success');
  } catch (error) { button.disabled = false; UI.toast(error.message, 'error'); }
});

document.querySelector('#certificate-table').addEventListener('click', async (event) => {
  const actionButton = event.target.closest('[data-certificate-action]');
  const downloadLink = event.target.closest('[data-certificate-download]');
  if (downloadLink) {
    event.preventDefault();
    try {
      const response = await fetch(downloadLink.href, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) { const data = await response.json(); throw new Error(data.mensaje || 'No se pudo descargar la constancia.'); }
      const blob = await response.blob(); const url = URL.createObjectURL(blob); const download = document.createElement('a'); download.href = url; download.download = 'constancia.pdf'; download.click(); URL.revokeObjectURL(url);
    } catch (error) { UI.toast(error.message, 'error'); }
    return;
  }
  if (!actionButton) return;
  const authorizing = actionButton.dataset.certificateAction === 'autorizar';
  const confirmed = await UI.confirm(authorizing
    ? { title: '¿Autorizar esta constancia?', message: 'Se generará el documento y el docente podrá descargarlo.', confirmText: 'Autorizar y generar' }
    : { title: '¿Rechazar esta constancia?', confirmText: 'Rechazar', cancelText: 'Volver', danger: true });
  if (!confirmed) return;
  actionButton.disabled = true;
  try {
    await request(`/constancias/${actionButton.dataset.certificate}/${actionButton.dataset.certificateAction}`, { method: 'PATCH' });
    loadCertificates();
    loadDashboard();
    UI.toast(authorizing ? 'Constancia autorizada y generada.' : 'Constancia rechazada.', 'success');
  } catch (error) { actionButton.disabled = false; UI.toast(error.message, 'error'); }
});

document.querySelector('#inscription-table').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-cancel-inscription]');
  if (!button || !await UI.confirm({ title: '¿Cancelar esta inscripción?', message: 'El docente no será eliminado; se conservará su historial.', confirmText: 'Cancelar inscripción', cancelText: 'Volver', danger: true })) return;
  button.disabled = true;
  try {
    await request(`/administradores/inscripciones/${button.dataset.cancelInscription}/cancelar`, { method: 'PATCH' });
    loadDashboard(); loadPendingPayments();
    document.dispatchEvent(new Event('yesems:admin-data-changed'));
    UI.toast('Inscripción cancelada.', 'success');
  } catch (error) { button.disabled = false; UI.toast(error.message, 'error'); }
});

document.querySelector('#logout-button').addEventListener('click', () => { localStorage.removeItem('yesems_admin_token'); localStorage.removeItem('yesems_administrador'); window.location.href = './admin-login.html'; });
