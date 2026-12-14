const API_URL = 'https://yesems-sistema-1.onrender.com/api';
const token = localStorage.getItem('yesems_token');
const inscriptionId = new URLSearchParams(window.location.search).get('inscripcion');
const pageMessage = document.querySelector('#page-message');
const formMessage = document.querySelector('#form-message');
document.querySelector('#footer-year').textContent = new Date().getFullYear();
let enrollment = null;

function isMercadoPagoUrl(value) {
  const checkout = new URL(value);
  const host = checkout.hostname.toLowerCase();
  const validHost = host === 'mercadopago.com' || host.endsWith('.mercadopago.com')
    || host === 'mercadopago.com.mx' || host.endsWith('.mercadopago.com.mx');
  return checkout.protocol === 'https:' && validHost ? checkout : null;
}

if (!token || !inscriptionId || !/^\d+$/.test(inscriptionId)) {
  window.location.replace('./cursos.html');
} else { loadPayment(); }

const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
function setText(id, value) { document.querySelector(id).textContent = value || '—'; }
function availabilityLabel(item) {
  return '100% en línea · a tu ritmo';
}
// Portada del curso si el sitio tiene una propia; si no, la inicial del nombre sobre el fondo nocturno.
const COVERS = new Set(['docencia-2027-mccems', 'docencia-2027-acuerdos', 'docencia-2027-usicamm']);
function showCover(item) {
  const box = document.querySelector('#course-cover');
  document.querySelector('#course-initial').textContent = Array.from((item.curso_nombre || 'Y').trim())[0]?.toLocaleUpperCase('es-MX') || 'Y';
  if (!COVERS.has(item.curso_clave) || box.querySelector('img')) return;
  const img = document.createElement('img');
  img.src = `./assets/portadas/${item.curso_clave}.jpg`; img.alt = ''; img.width = 1200; img.height = 750; img.decoding = 'async';
  img.addEventListener('error', () => img.remove());
  box.append(img);
}
async function loadPayment() {
  try {
    const response = await fetch(`${API_URL}/pagos/mio/${encodeURIComponent(inscriptionId)}`, { headers: { Authorization: `Bearer ${token}` } });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.mensaje || data.error || 'No se pudo cargar la inscripción.');
    enrollment = data.inscripcion;
    setText('#enrollment-status', InscripcionEstado.estado(enrollment));
    document.querySelector('#enrollment-status').className = `badge ${InscripcionEstado.clase(enrollment)}`;
    setText('#course-name', enrollment.curso_nombre);
    setText('#course-description', enrollment.curso_descripcion);
    showCover(enrollment);
    setText('#student-folio', enrollment.folio);
    setText('#service-availability', availabilityLabel(enrollment));
    setText('#payment-amount', money.format(Number(enrollment.monto_total)));
    pageMessage.hidden = true;
    document.querySelector('#payment-layout').hidden = false;
    const paid = enrollment.pagos.filter(p => p.estado === 'completado').reduce((sum, p) => sum + Number(p.monto), 0);
    if (enrollment.estado_inscripcion === 'cancelada') {
      return showStatus({ tone: 'muted', title: 'Inscripción cancelada', text: 'Esta inscripción está cancelada. Si es un error, contacta a YES EMS.' });
    }
    if (paid >= Number(enrollment.monto_total)) {
      return showStatus({ tone: 'done', title: 'Pago confirmado', text: 'Tu pago ya está confirmado. Entra a tu panel para comenzar el curso.', actions: [link('Ir a mi panel', './panel.html', 'primary-button')] });
    }
    setText('#payment-amount', money.format(Math.max(0, Number(enrollment.monto_total) - paid)));
    const lastCancelled = [...enrollment.pagos].reverse().find(p => p.estado === 'cancelado');
    if (lastCancelled) formMessage.textContent = cancelledMessage(lastCancelled);
    if (enrollment.pagos.some((payment) => payment.estado === 'pendiente')) {
      showPending();
      const result = new URLSearchParams(window.location.search).get('resultado');
      if (result === 'success') statusText.textContent = 'Mercado Pago recibió tu pago. Estamos esperando su confirmación; esta página se actualizará sola.';
      if (result === 'success' || result === 'pending') watchConfirmation();
    }
  } catch (error) { pageMessage.textContent = error instanceof TypeError ? 'No se pudo conectar con el servidor.' : error.message; }
}
// Mensaje según por qué se canceló el último intento: no es lo mismo una tarjeta rechazada que un comprobante.
function cancelledMessage(payment) {
  if (['abandoned', 'withdrawn'].includes(payment.mp_status)) return '';
  if (payment.metodo_pago !== 'mercado_pago') return 'Tu comprobante anterior no fue aprobado. Revisa con YES EMS y sube el comprobante correcto, o paga con Mercado Pago.';
  if (payment.mp_status === 'preference_error') return 'No se pudo abrir Mercado Pago en tu intento anterior. Puedes intentarlo de nuevo o pagar por transferencia.';
  if (['refunded', 'charged_back'].includes(payment.mp_status)) return 'Tu pago con Mercado Pago fue reembolsado o desconocido. Si es un error, contacta a YES EMS.';
  return 'Mercado Pago no aprobó tu último intento (tarjeta rechazada o pago cancelado). No se hizo ningún cargo: puedes intentarlo de nuevo o pagar por transferencia.';
}
// Deja el pago pendiente sin efecto para elegir otro método: un checkout sin pagar o un comprobante sin revisar.
async function changeMethod(payment, button) {
  const online = payment.metodo_pago === 'mercado_pago';
  const ok = window.UI?.confirm
    ? await UI.confirm({
      title: '¿Cambiar de método de pago?',
      message: online
        ? 'Se cancelará el pago en línea que dejaste pendiente. Si ya pagaste en Mercado Pago, espera unos minutos en lugar de cancelar.'
        : 'Se retirará el comprobante que enviaste y podrás pagar con Mercado Pago o subir otro comprobante. Si ya transferiste, no transfieras de nuevo: solo vuelve a subir el comprobante.',
      confirmText: online ? 'Cancelar pago en línea' : 'Retirar comprobante',
    })
    : window.confirm('Se dejará sin efecto el pago pendiente. ¿Continuar?');
  if (!ok) return;
  const label = button.textContent;
  button.disabled = true; button.textContent = 'Un momento…';
  try {
    const action = online ? 'cancelar-mercado-pago' : 'retirar-comprobante';
    const response = await fetch(`${API_URL}/pagos/mio/${encodeURIComponent(payment.id_pago)}/${action}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) throw new Error(data.mensaje || 'No se pudo cambiar el método de pago.');
    window.location.replace(`./pago.html?inscripcion=${encodeURIComponent(inscriptionId)}`);
  } catch (error) {
    statusText.textContent = error instanceof TypeError ? 'No se pudo conectar con el servidor.' : error.message;
    button.disabled = false; button.textContent = label;
  }
}
// Al volver de Mercado Pago, el aviso al servidor puede tardar unos segundos: se consulta de nuevo un rato.
let watching = false;
function watchConfirmation() {
  if (watching) return;
  watching = true;
  let tries = 0;
  const timer = setInterval(async () => {
    tries += 1;
    try {
      const response = await fetch(`${API_URL}/pagos/mio/${encodeURIComponent(inscriptionId)}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      const pagos = data?.inscripcion?.pagos || [];
      if (!pagos.some(p => p.estado === 'pendiente')) { clearInterval(timer); window.location.replace(`./pago.html?inscripcion=${encodeURIComponent(inscriptionId)}`); }
    } catch { /* se reintenta en el siguiente ciclo */ }
    if (tries >= 24) clearInterval(timer);
  }, 5000);
}
const form = document.querySelector('#payment-form');
const statusBox = document.querySelector('#payment-status');
const statusText = document.querySelector('#payment-status-text');
function link(text, href, className, external) {
  const a = document.createElement('a');
  a.textContent = text; a.href = href; a.className = className;
  if (external) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
  return a;
}
// Sustituye el formulario por una tarjeta de estado (en proceso, en revisión, confirmado o cancelado).
function showStatus({ tone, title, text, actions = [] }) {
  form.hidden = true;
  document.querySelector('.payment-lead').hidden = true;
  setText('#payment-title', 'Estado de tu pago');
  statusBox.hidden = false;
  statusBox.dataset.tone = tone;
  setText('#payment-status-title', title);
  statusText.textContent = text;
  document.querySelector('#payment-status-actions').replaceChildren(...actions);
}
function showPending() {
  const pendingPayment = enrollment.pagos.find((payment) => payment.estado === 'pendiente');
  const isMercadoPago = pendingPayment?.metodo_pago === 'mercado_pago';
  setText('#enrollment-status', isMercadoPago ? 'Pago en proceso' : 'En revisión');
  document.querySelector('#enrollment-status').className = 'badge badge--info';
  const actions = [];
  if (isMercadoPago && pendingPayment.mp_checkout_url) {
    try {
      const checkout = isMercadoPagoUrl(pendingPayment.mp_checkout_url);
      if (checkout) { const resume = link('Continuar pago en Mercado Pago', checkout.href, 'primary-button', true); resume.id = 'mercado-pago-resume'; actions.push(resume); }
    } catch { /* Ignore invalid provider URLs. */ }
  }
  if (!isMercadoPago || !pendingPayment.mp_payment_id) {
    const change = document.createElement('button');
    change.id = isMercadoPago ? 'mercado-pago-switch' : 'receipt-switch';
    change.type = 'button';
    change.className = 'secondary-button';
    change.textContent = isMercadoPago ? 'Cambiar método de pago' : 'Cambiar método o comprobante';
    change.addEventListener('click', () => changeMethod(pendingPayment, change));
    actions.push(change);
  }
  showStatus(isMercadoPago
    ? { tone: 'wait', title: 'Pago en proceso en Mercado Pago', text: pendingPayment.mp_payment_id
      ? 'Mercado Pago está procesando tu pago. Tu inscripción se habilita en cuanto lo apruebe; no necesitas hacer nada más.'
      : 'Aún no recibimos tu pago. Puedes continuar en Mercado Pago o cambiar a transferencia bancaria.', actions }
    : { tone: 'review', title: 'Comprobante en revisión', text: 'Recibimos tu comprobante. Administración lo coteja con el dinero recibido y te avisaremos en Mi panel. Mientras no lo revise, puedes cambiar de método o subir otro comprobante.', actions });
}
const receiptInput = document.querySelector('#receipt');
const submitButton = document.querySelector('#submit-button');
const selectedMethod = () => form.querySelector('input[name="method"]:checked')?.value || 'mercado_pago';
function updatePaymentMethod() {
  const isMercadoPago = selectedMethod() === 'mercado_pago';
  document.querySelector('#mp-panel').hidden = !isMercadoPago;
  document.querySelector('#transfer-panel').hidden = isMercadoPago;
  receiptInput.required = !isMercadoPago;
  submitButton.textContent = isMercadoPago ? 'Pagar con Mercado Pago' : 'Enviar comprobante';
}
form.querySelectorAll('input[name="method"]').forEach((radio) => radio.addEventListener('change', () => {
  if (!formMessage.classList.contains('success')) formMessage.textContent = '';
  updatePaymentMethod();
}));
updatePaymentMethod();
form.addEventListener('submit', async (event) => {
  event.preventDefault(); formMessage.textContent = ''; formMessage.classList.remove('success');
  const method = selectedMethod();
  if (method === 'mercado_pago') {
    submitButton.disabled = true;
    submitButton.textContent = 'Conectando con Mercado Pago…';
    try {
      const response = await fetch(`${API_URL}/pagos/mio/mercado-pago`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_inscripcion: inscriptionId }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.mensaje || 'No se pudo iniciar el pago en línea.');
      const checkout = isMercadoPagoUrl(data.checkout_url);
      if (!checkout) throw new Error('Mercado Pago devolvió una dirección de pago no válida.');
      window.location.assign(checkout.href);
    } catch (error) {
      formMessage.textContent = error instanceof TypeError ? 'No se pudo conectar con el servidor.' : error.message;
      submitButton.disabled = false;
      submitButton.textContent = 'Pagar con Mercado Pago';
    }
    return;
  }
  const receipt = receiptInput.files[0];
  if (!receipt) { formMessage.textContent = 'Adjunta el comprobante de tu transferencia para continuar.'; receiptInput.focus(); return; }
  if (receipt.size > 5 * 1024 * 1024) { formMessage.textContent = 'El comprobante no puede superar 5 MB.'; return; }
  submitButton.disabled = true; submitButton.textContent = 'Enviando comprobante…';
  try {
    const paymentData = new FormData();
    paymentData.append('id_inscripcion', inscriptionId);
    paymentData.append('metodo_pago', 'transferencia');
    paymentData.append('referencia', document.querySelector('#reference').value.trim());
    paymentData.append('comprobante', receipt);
    const response = await fetch(`${API_URL}/pagos/mio`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: paymentData });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.mensaje || data.error || 'No se pudo registrar el pago.');
    await loadPayment();
  } catch (error) { formMessage.textContent = error instanceof TypeError ? 'No se pudo conectar con el servidor.' : error.message; submitButton.disabled = false; submitButton.textContent = 'Enviar comprobante'; }
});
document.querySelector('#logout-button').addEventListener('click', () => { localStorage.removeItem('yesems_token'); localStorage.removeItem('yesems_usuario'); window.location.href = './cursos.html'; });
