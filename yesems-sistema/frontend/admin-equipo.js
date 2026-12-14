// Administradores: lista de personas con acceso, alta con clave y contraseña, baja y cambio de la contraseña propia.
(() => {
  const section = document.querySelector('#equipo');
  if (!section) return;
  const API = 'https://yesems-sistema-1.onrender.com/api/administradores';
  const token = () => localStorage.getItem('yesems_admin_token');
  const me = (() => { try { return JSON.parse(localStorage.getItem('yesems_administrador') || '{}'); } catch { return {}; } })();
  const $ = (id) => section.querySelector(`#${id}`);
  const list = $('team-list');
  const message = $('team-message');
  const loginUrl = new URL('./admin/', location.href).href;
  $('team-login-url').textContent = loginUrl.replace(/^https?:\/\//, '');

  async function call(path = '', options = {}) {
    const response = await fetch(`${API}${path}`, {
      ...options,
      headers: { Authorization: `Bearer ${token()}`, ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) { location.href = './admin-login.html'; throw new Error('Tu sesión terminó.'); }
    if (!response.ok || data.ok === false) throw new Error(data.mensaje || data.error || 'No se pudo completar la acción.');
    return data;
  }
  const failure = (error) => (error instanceof TypeError ? 'No se pudo conectar con el servidor.' : error.message);
  const initials = (a) => `${Array.from(a.nombre || '?')[0] || ''}${Array.from(a.apellido || '')[0] || ''}`.toLocaleUpperCase('es-MX');
  const date = (value) => (value ? new Date(value).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

  function item(admin) {
    const li = document.createElement('li');
    li.className = 'team-item';
    const own = Number(admin.id_administrador) === Number(me.id_administrador);
    const avatar = document.createElement('span'); avatar.className = 'team-avatar'; avatar.textContent = initials(admin); avatar.setAttribute('aria-hidden', 'true');
    const info = document.createElement('div'); info.className = 'team-info';
    const name = document.createElement('strong'); name.textContent = `${admin.nombre} ${admin.apellido}`;
    if (own) { const tag = document.createElement('span'); tag.className = 'team-you'; tag.textContent = 'Tú'; name.append(' ', tag); }
    const meta = document.createElement('span'); meta.className = 'team-meta';
    const key = document.createElement('code'); key.className = 'team-key'; key.textContent = admin.clave || 'sin clave';
    meta.append(key, ` · Alta ${date(admin.created_at)}`);
    info.append(name, meta);
    li.append(avatar, info);
    if (!own) {
      const remove = document.createElement('button');
      remove.type = 'button'; remove.className = 'team-remove'; remove.textContent = 'Quitar acceso';
      remove.setAttribute('aria-label', `Quitar acceso a ${admin.nombre} ${admin.apellido}`);
      remove.addEventListener('click', () => removeAdmin(admin, remove));
      li.append(remove);
    }
    return li;
  }

  async function load() {
    try {
      const { administradores = [] } = await call();
      list.replaceChildren(...administradores.map(item));
      $('team-count').textContent = `${administradores.length} ${administradores.length === 1 ? 'persona' : 'personas'}`;
      message.hidden = administradores.length > 0;
      if (!administradores.length) message.textContent = 'No hay administradores activos.';
    } catch (error) { message.hidden = false; message.textContent = failure(error); }
  }

  async function removeAdmin(admin, button) {
    const ok = window.UI?.confirm
      ? await UI.confirm({ title: `¿Quitar el acceso a ${admin.nombre}?`, message: `La clave «${admin.clave}» dejará de funcionar de inmediato. Su historial se conserva.`, confirmText: 'Quitar acceso', danger: true })
      : window.confirm(`¿Quitar el acceso a ${admin.nombre}?`);
    if (!ok) return;
    button.disabled = true;
    try {
      await call(`/${encodeURIComponent(admin.id_administrador)}`, { method: 'DELETE' });
      window.UI?.toast?.(`${admin.nombre} ya no tiene acceso al panel.`);
      await load();
    } catch (error) { button.disabled = false; window.UI?.toast ? UI.toast(failure(error), 'error') : alert(failure(error)); }
  }

  const form = $('team-form');
  const keyInput = $('team-key');
  keyInput.addEventListener('input', () => { keyInput.value = keyInput.value.toLowerCase().replace(/\s+/g, ''); });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const out = $('team-form-message'); out.textContent = ''; out.classList.remove('is-ok');
    if (!form.checkValidity()) { out.textContent = 'Revisa los campos marcados.'; form.reportValidity(); return; }
    const button = $('team-submit'); button.disabled = true; button.textContent = 'Agregando…';
    try {
      const body = { nombre: $('team-name').value.trim(), apellido: $('team-lastname').value.trim(), clave: keyInput.value.trim(), password: $('team-password').value };
      const { administrador } = await call('/registrar', { method: 'POST', body: JSON.stringify(body) });
      form.reset();
      out.classList.add('is-ok');
      out.textContent = `Listo. ${administrador.nombre} ya puede entrar con la clave «${administrador.clave}» y la contraseña que le asignaste.`;
      await load();
    } catch (error) { out.textContent = failure(error); }
    finally { button.disabled = false; button.textContent = 'Agregar administrador'; }
  });

  const passwordForm = $('team-password-form');
  passwordForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const out = $('team-password-message'); out.textContent = ''; out.classList.remove('is-ok');
    if (!passwordForm.checkValidity()) { out.textContent = 'La contraseña nueva debe tener al menos 8 caracteres.'; passwordForm.reportValidity(); return; }
    const button = $('team-password-submit'); button.disabled = true;
    try {
      await call('/mi-contrasena', { method: 'PATCH', body: JSON.stringify({ actual: $('team-current').value, nueva: $('team-new').value }) });
      passwordForm.reset(); out.classList.add('is-ok'); out.textContent = 'Tu contraseña se actualizó.';
    } catch (error) { out.textContent = failure(error); }
    finally { button.disabled = false; }
  });

  load();
})();
