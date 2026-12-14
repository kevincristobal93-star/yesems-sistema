/* Acceso compartido: no simula verificaciones ni incluye claves privadas. */
(() => {
  const api = 'https://yesems-sistema-1.onrender.com/api';
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = './acceso.css?v=4'; document.head.append(css);
  const dialog = document.createElement('dialog');
  dialog.id = 'verified-access'; dialog.setAttribute('aria-labelledby', 'verified-title');
  dialog.innerHTML = `<button type="button" class="access-close" aria-label="Cerrar">×</button>
    <header class="access-head">
    <span class="access-badge"><img class="access-logo" src="./assets/yesems-logo.png" alt="YES EMS"></span>
    <p class="access-eyebrow">Portal docente · YES EMS</p><h2 id="verified-title">Iniciar sesión</h2>
    <p class="access-intro" id="access-intro">Tus cursos y constancias, en un solo lugar.</p>
    </header>
    <div class="access-body">
    <p id="access-course"></p>
    <div class="access-switch"><p id="access-register-prompt">¿Es tu primera vez? <button type="button" id="access-register-mode">Crear una cuenta</button></p><p id="access-login-prompt" hidden>¿Ya tienes cuenta? <button type="button" id="access-login-mode">Iniciar sesión</button></p></div>
    <section id="access-method-choice" class="access-choice" aria-label="Método de acceso" hidden>
      <button type="button" id="access-choose-google">Continuar con Google</button>
      <button type="button" id="access-choose-email">Continuar con correo</button>
    </section>
    <section id="access-email-choice" class="access-choice" aria-label="Tipo de acceso por correo" hidden>
      <p>¿Ya tienes una cuenta?</p>
      <button type="button" id="access-email-existing">Sí, iniciar sesión</button>
      <button type="button" id="access-email-new">No, crear cuenta</button>
      <button type="button" class="access-back" id="access-email-back">Volver a elegir método</button>
    </section>
    <ol id="access-steps" class="access-steps" hidden aria-label="Pasos para crear tu cuenta"><li>Verifica tu correo</li><li>Completa tu perfil</li><li>Crea tu contraseña</li></ol>
    <form id="access-login-form" hidden>
      <label>Correo electrónico<input id="access-login-email" type="email" autocomplete="username" required maxlength="150" placeholder="tu@correo.com"></label>
      <label>Contraseña de YES EMS<input id="access-login-password" type="password" autocomplete="current-password" required maxlength="72"></label>
      <button type="submit">Entrar al panel</button>
      <button type="button" id="access-recover">Olvidé mi contraseña</button>
      <button type="button" id="access-other">Recibir un código por correo</button>
    </form>
    <section id="access-recovery" hidden>
      <form id="access-recovery-send"><label>Correo registrado<input id="access-recovery-email" type="email" autocomplete="email" required maxlength="150"></label><button type="submit">Solicitar código de recuperación</button></form>
      <form id="access-recovery-reset" hidden>
        <label>Código recibido<input id="access-recovery-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>
        <label>Nueva contraseña de YES EMS<input id="access-recovery-password" type="password" autocomplete="new-password" minlength="12" maxlength="72" required></label>
        <label>Confirmar contraseña<input id="access-recovery-confirm" type="password" autocomplete="new-password" minlength="12" maxlength="72" required></label>
        <p class="access-note">Usa al menos 12 caracteres. Al cambiarla se cerrarán las sesiones anteriores.</p>
        <button type="submit">Guardar nueva contraseña</button>
      </form>
      <p class="access-note">La contraseña de Google se recupera directamente con Google.</p><a href="https://accounts.google.com/signin/recovery" target="_blank" rel="noopener noreferrer">Recuperar mi cuenta de Google</a>
      <button type="button" id="access-recovery-back">Volver a iniciar sesión</button>
    </section>
    <div id="access-identify" hidden>
    <div class="access-provider"><div id="access-google"></div><p id="access-google-note" class="access-note"></p></div>
    <button type="button" class="access-back" id="access-google-back" hidden>Volver a elegir método</button>
    <div class="access-divider">o con tu correo electrónico</div>
    <section id="access-registration" hidden aria-label="Datos de la nueva cuenta">
    <p class="access-note">Completa los datos de tu nueva cuenta de YES EMS.</p>
    <div class="access-profile"><label>Nombre(s)<input id="access-name" autocomplete="given-name" maxlength="100"></label>
    <label>Apellidos<input id="access-lastname" autocomplete="family-name" maxlength="100"></label>
    <label class="access-phone">Teléfono de contacto<input id="access-phone" type="tel" autocomplete="tel" maxlength="20" placeholder="10 dígitos o código de país"></label></div>
    <p class="access-note">Usaremos tu teléfono solo para contacto.</p></section>
    <form id="access-email-form"><label>Correo electrónico<input id="access-email" type="email" autocomplete="email" maxlength="150" required placeholder="tu@correo.com"></label>
    <button id="access-send" type="submit">Continuar con correo</button></form>
    <form id="access-code-form" hidden><label>Código de verificación<input id="access-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required placeholder="6 dígitos"></label>
    <button type="submit">Verificar y continuar</button><p class="access-note">Vence en 10 minutos. Para reenviar, espera al menos 60 segundos.</p></form>
    </div>
    <form id="access-setup-form" hidden>
      <p class="access-note" id="access-setup-note">Tu correo ya está verificado.</p>
      <label>Correo verificado<input id="access-verified-email" type="email" autocomplete="username" readonly></label>
      <label>Contraseña de YES EMS<input id="access-new-password" type="password" autocomplete="new-password" minlength="12" maxlength="72" required></label>
      <label>Confirmar contraseña<input id="access-confirm-password" type="password" autocomplete="new-password" minlength="12" maxlength="72" required></label>
      <p class="access-note">Usa al menos 12 caracteres (máximo 72 bytes). Crea una contraseña distinta de la de Google: YES EMS nunca te pide tu contraseña de Gmail.</p>
      <button type="submit">Crear contraseña y entrar</button>
      <button type="button" id="access-profile-back" hidden>Volver a mis datos</button>
      <button type="button" id="access-verify-again">Volver a verificar mi cuenta</button>
    </form>
    <p id="access-message" role="status" aria-live="polite"></p>
    <div id="access-login-help" hidden><button type="button" id="access-return-login">Volver al inicio de sesión</button>
    <button type="button" id="access-recovery-link">¿Olvidaste tu contraseña?</button></div>
    </div>`;
  document.body.append(dialog);
  const get = id => dialog.querySelector('#' + id);
  get('access-identify').insertBefore(get('access-login-form'), get('access-email-form'));
  get('access-setup-form').insertBefore(get('access-registration'), get('access-new-password').parentElement);
  const profileNext = document.createElement('button');
  profileNext.type = 'button'; profileNext.id = 'access-profile-next'; profileNext.textContent = 'Continuar: crear contraseña';
  get('access-registration').append(profileNext);
  const passwordFields = [get('access-new-password').parentElement, get('access-confirm-password').parentElement, get('access-setup-form').querySelector('button[type=submit]')];
  function step(number) {
    get('access-steps').hidden = false;
    [...get('access-steps').children].forEach((item,index)=>{
      if(index+1===number)item.setAttribute('aria-current','step');else item.removeAttribute('aria-current');
    });
  }
  function profileStep(show) {
    get('access-registration').hidden = !show;
    passwordFields.forEach(el=>{el.hidden=show;});
    get('access-profile-back').hidden=show || !get('access-name').required;
    step(show ? 2 : 3);
    get('verified-title').textContent=show?'Completa tu perfil':'Crea tu contraseña de YES EMS';
    get('access-setup-note').textContent=show?'Completa los datos que faltan. Conservaremos los que ya están registrados.':'Último paso: crea una contraseña propia de YES EMS.';
  }
  get('access-profile-back').onclick=()=>{if(!busy)profileStep(true);};
  profileNext.onclick=()=>{
    if(busy)return;
    const inputs=[...get('access-registration').querySelectorAll('input')];
    if(inputs.some(input=>!input.reportValidity()))return;
    profileStep(false);get('access-new-password').focus();
  };
  let course; let sentEmail; let busy = false; let version = 0; let sdk; let mailEnabled = false;
  let setupToken = null; let setupFromGoogle = false;
  function methodChoice() {
    clearSetup();
    get('access-method-choice').hidden=false;get('access-email-choice').hidden=true;
    get('access-identify').hidden=true;get('access-recovery').hidden=true;get('access-login-help').hidden=true;
    get('access-steps').hidden=true;get('access-message').textContent='';
    get('verified-title').textContent='Entrar al Portal docente';
    get('access-intro').textContent='Elige cómo quieres acceder a tus cursos, solicitudes, pagos y constancias.';
    dialog.dataset.mode='choice';dialog.scrollTop=0;
  }
  function emailChoice() {
    get('access-method-choice').hidden=true;get('access-email-choice').hidden=false;
    get('access-identify').hidden=true;get('access-message').textContent='';
    get('verified-title').textContent='Acceso con correo';
    get('access-intro').textContent='Indica si ya tienes una cuenta YES EMS o si vas a crearla.';
    dialog.dataset.mode='email-choice';dialog.scrollTop=0;
  }
  function googleMode() {
    get('access-method-choice').hidden=true;get('access-email-choice').hidden=true;
    get('access-identify').hidden=false;get('access-login-form').hidden=true;
    get('access-identify').querySelector('.access-provider').hidden=false;
    get('access-email-form').hidden=true;get('access-code-form').hidden=true;get('access-registration').hidden=true;
    get('access-recovery').hidden=true;get('access-login-help').hidden=true;
    get('access-identify').querySelector('.access-divider').hidden=true;
    get('access-google-back').hidden=false;
    get('verified-title').textContent='Continuar con Google';
    get('access-intro').textContent='Autoriza tu cuenta de Google para entrar al Portal docente.';
    get('access-message').textContent='';dialog.dataset.mode='google';
  }
  get('access-choose-google').onclick=googleMode;
  get('access-choose-email').onclick=emailChoice;
  get('access-email-back').onclick=methodChoice;
  get('access-email-existing').onclick=()=>mode(false);
  get('access-email-new').onclick=()=>mode(true);
  get('access-google-back').onclick=methodChoice;
  function clearSetup() {
    setupToken = null; setupFromGoogle = false;
    get('access-setup-form').reset(); get('access-setup-form').hidden = true;
    get('access-identify').hidden = false;
    get('access-method-choice').hidden = true;get('access-email-choice').hidden = true;
    get('access-identify').querySelector('.access-provider').hidden=false;get('access-google-back').hidden=true;
    get('access-identify').querySelector('.access-divider').hidden = false;
    dialog.querySelector('.access-switch').hidden = false;
    get('access-registration').querySelectorAll('input').forEach(input => { input.required = false; });
  }
  function data() { return { nombre:get('access-name').value.trim(),apellido:get('access-lastname').value.trim(),telefono:get('access-phone').value.trim() }; }
  function mode(register) {
    if (busy) return;
    clearSetup();
    get('access-method-choice').hidden=true;get('access-email-choice').hidden=true;
    get('access-identify').hidden=false;get('access-identify').querySelector('.access-provider').hidden=true;
    get('access-google-back').hidden=true;
    get('access-identify').querySelector('.access-divider').hidden=true;
    get('access-login-form').hidden=register;get('access-email-form').hidden=!register;get('access-recovery').hidden=true;
    get('access-message').textContent='';get('access-steps').hidden=!register;
    if(register)step(1);
    get('access-registration').hidden=true;
    get('access-register-prompt').hidden=register;
    get('access-login-prompt').hidden=!register;
    get('access-login-help').hidden=true;
    get('verified-title').textContent=register?'Crear tu cuenta':'Iniciar sesión';
    get('access-intro').textContent=register?'Primero verifica tu correo. Después crearás tu contraseña de YES EMS.':'Tus cursos y constancias, en un solo lugar.';
    dialog.dataset.mode=register?'register':'login';
    sentEmail=null;get('access-code-form').hidden=true;get('access-code').value='';
    get('access-send').textContent='Continuar con correo';
    dialog.scrollTop=0;
  }
  get('access-login-mode').onclick=()=>mode(false);
  get('access-register-mode').onclick=()=>mode(true);
  function passwordMode() {
    if(busy)return;
    mode(false);get('access-login-email').focus();
  }
  function recoveryMode() {
    if(busy)return;
    mode(false);get('access-identify').hidden=true;get('access-login-help').hidden=true;
    get('access-recovery').hidden=false;get('access-recovery-reset').hidden=true;
    get('verified-title').textContent='Recuperar contraseña';
    get('access-intro').textContent='Recupera el acceso a tu cuenta de YES EMS.';
    get('access-recovery-email').value=get('access-login-email').value;
    get('access-recovery-email').focus();
  }
  get('access-return-login').onclick=passwordMode;
  get('access-other').onclick=()=>{
    if(busy)return;
    get('access-email').value=get('access-login-email').value;
    get('access-login-form').hidden=true;get('access-email-form').hidden=false;
    get('access-login-help').hidden=false;get('access-message').textContent='';
    get('access-email').focus();
  };
  get('access-recover').onclick=recoveryMode;
  get('access-recovery-link').onclick=recoveryMode;
  get('access-recovery-back').onclick=passwordMode;
  get('access-login-form').onsubmit=e=>{e.preventDefault();action(async()=>{
    const response=await fetch(api+'/usuarios/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:get('access-login-email').value.trim(),password:get('access-login-password').value}),signal:AbortSignal.timeout(20000)});
    const result=await response.json();
    if(!response.ok||!result.ok)throw new Error(result.mensaje||'No pudimos iniciar sesión. Reintenta o recupera tu contraseña.');
    finish(result);
  });};
  get('access-recovery-send').onsubmit=e=>{e.preventDefault();action(async()=>{
    const result=await request('password/codigo',{email:get('access-recovery-email').value.trim()});
    get('access-recovery-reset').hidden=false;get('access-recovery-code').value='';get('access-recovery-code').focus();get('access-message').textContent=result.mensaje;
  });};
  get('access-recovery-email').oninput=()=>{get('access-recovery-reset').hidden=true;};
  get('access-recovery-reset').onsubmit=e=>{e.preventDefault();action(async()=>{
    const password=get('access-recovery-password').value,confirmacion=get('access-recovery-confirm').value;
    if(password!==confirmacion)throw new Error('Las contraseñas no coinciden.');
    const result=await request('password/restablecer',{email:get('access-recovery-email').value.trim(),codigo:get('access-recovery-code').value,password,confirmacion});
    localStorage.removeItem('yesems_token');localStorage.removeItem('yesems_usuario');
    get('access-recovery-reset').reset();get('access-recovery').hidden=true;
    get('access-identify').hidden=false;get('access-email-form').hidden=true;get('access-code-form').hidden=true;
    get('access-login-form').hidden=false;get('access-login-password').value='';
    get('access-login-email').value=get('access-recovery-email').value;
    get('verified-title').textContent='Inicia sesión de nuevo';get('access-intro').textContent='Tu contraseña fue actualizada.';
    get('access-message').textContent=result.mensaje;get('access-login-password').focus();
  });};
  get('access-verify-again').onclick=()=>{ if (!busy) { mode(true); get('access-message').textContent='Verifica nuevamente tu cuenta para continuar.'; } };
  async function request(path, body) {
    const res = await fetch(api + '/acceso/' + path, { method:body ? 'POST':'GET',headers:body ? {'Content-Type':'application/json'}:undefined,body:body ? JSON.stringify(body):undefined,signal:AbortSignal.timeout(20000) });
    const result = await res.json(); if (!res.ok || !result.ok) throw new Error(result.mensaje || 'No fue posible continuar.'); return result;
  }
  async function action(fn) {
    if (busy) return; busy = true; dialog.setAttribute('aria-busy','true');
    dialog.querySelectorAll('button[type=submit]').forEach(b=>b.disabled=true);
    get('access-message').textContent='Procesando…';
    try { await fn(); } catch(error) { get('access-message').textContent=error instanceof TypeError || error.name==='TimeoutError' ? 'No se pudo conectar. Intenta nuevamente.' : error.message; }
    finally { busy=false;dialog.removeAttribute('aria-busy');dialog.querySelectorAll('button[type=submit]').forEach(b=>b.disabled=false);get('access-send').disabled=!mailEnabled; }
  }
  function finish(result, fromGoogle = false) {
    if (result.setup_required) {
      localStorage.removeItem('yesems_token');localStorage.removeItem('yesems_usuario');
      setupToken = result.setup_token; setupFromGoogle = fromGoogle;
      get('access-identify').hidden = true;
      get('access-login-form').hidden = true;
      get('access-login-help').hidden = true;
      dialog.querySelector('.access-switch').hidden = true;
      get('access-setup-form').hidden = false;
      get('access-verified-email').value = result.email;
      get('access-registration').hidden = !result.needs_profile;
      get('access-registration').querySelectorAll('input').forEach(input => { input.required = Boolean(result.needs_profile); });
      for(const [key,id] of Object.entries({nombre:'access-name',apellido:'access-lastname',telefono:'access-phone'})) {
        get(id).value=result.profile?.[key]||'';
        get(id).readOnly=Boolean(result.profile?.[key]);
      }
      profileStep(Boolean(result.needs_profile));
      get('access-intro').textContent = 'Tu correo ya está verificado. Completa este paso para acceder a tu cuenta.';
      get('access-message').textContent = 'Esta autorización dura 10 minutos. No se cambiará tu contraseña de Google.';
      get(result.needs_profile ? 'access-name' : 'access-new-password').focus();
      dialog.scrollTop = 0;
      return;
    }
    localStorage.setItem('yesems_token', result.token);localStorage.setItem('yesems_usuario',JSON.stringify(result.usuario));
    window.location.href='./panel.html'+(course?.id_curso?'?curso='+encodeURIComponent(course.id_curso):'');
  }
  function loadGoogle() {
    if (!sdk) sdk = new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;s.onload=resolve;s.onerror=()=>{sdk=null;reject(new Error('Google no pudo cargar. Usa tu correo o intenta de nuevo.'));};document.head.append(s);});
    return sdk;
  }
  async function google(clientId, current) {
    const [state] = await Promise.all([request('google/reto',{}),loadGoogle()]);
    if (current!==version || !dialog.open) return;
    window.google.accounts.id.initialize({client_id:clientId,nonce:state.nonce,auto_select:false,callback: response=>action(async()=>{
      if (current!==version || !dialog.open || setupToken) return;
      try { finish(await request('google',{credential:response.credential,challenge:state.challenge}),true); }
      catch(error) { await google(clientId,current); throw error; }
    })});
    get('access-google').replaceChildren();
    window.google.accounts.id.renderButton(get('access-google'),{theme:'outline',size:'large',text:'continue_with',shape:'rectangular',width:Math.min(400,Math.max(200,dialog.clientWidth-80)),locale:'es'});
  }
  get('access-email-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{
    const address=get('access-email').value.trim().toLowerCase();
    const result=await request('codigo',{email:address});sentEmail=address;
    get('access-send').textContent='Reenviar código';
    get('access-code-form').hidden=false;get('access-code').value='';get('access-code').focus();get('access-message').textContent=result.mensaje;
  });});
  get('access-email').addEventListener('input',()=>{sentEmail=null;get('access-code-form').hidden=true;});
  get('access-code-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{
    if (!sentEmail) throw new Error('Solicita un código para tu correo.');
    finish(await request('correo',{...data(),email:sentEmail,codigo:get('access-code').value}));
  });});
  get('access-setup-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{
    if (!setupToken) throw new Error('Verifica nuevamente tu correo para crear la contraseña.');
    const password=get('access-new-password').value;
    const confirmacion=get('access-confirm-password').value;
    if (password!==confirmacion) throw new Error('Las contraseñas no coinciden.');
    if (new TextEncoder().encode(password).length>72) throw new Error('La contraseña supera el máximo de 72 bytes. Usa menos caracteres.');
    const result=await request('password/crear',{setup_token:setupToken,password,confirmacion,...data()});
    const fromGoogle=setupFromGoogle;
    clearSetup();
    finish(result,fromGoogle);
  });});
  dialog.querySelector('.access-close').onclick=()=>{if(!busy)dialog.close();};
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  dialog.addEventListener('close',()=>{version++;clearSetup();get('access-code').value='';get('access-login-password').value='';get('access-recovery-reset').reset();});
  window.YesemsAccess={open:async(selected=null,register=false)=>{
    if(dialog.open || busy)return;
    if(Boolean(document.querySelector('#registration-form'))) mode(true);
    else if(register) emailChoice();
    else methodChoice();
    course=selected;sentEmail=null;mailEnabled=false;version++;const current=version;
    get('access-course').textContent=course?.nombre ? 'Curso: '+course.nombre : '';
    get('access-code-form').hidden=true;get('access-code').value='';get('access-message').textContent='Consultando opciones de acceso…';
    get('access-google').replaceChildren();get('access-google-note').textContent='';get('access-send').disabled=true;
    dialog.showModal();
    try {
      const options=await request('config');if(current!==version)return;
      mailEnabled=options.correo;get('access-send').disabled=!mailEnabled;
      get('access-message').textContent=options.correo?'':'El envío de códigos aún no está habilitado. Si ya tienes cuenta, utiliza tu contraseña.';
      if(options.google_client_id) await google(options.google_client_id,current);
      else get('access-google-note').textContent='El acceso con Google aún no está habilitado.';
    } catch(error) { get('access-message').textContent='No se pudieron cargar las opciones. Cierra esta ventana y vuelve a intentar.'; }
  }};
  const legacy = document.querySelector('#registration-form');
  const existing = legacy || document.querySelector('#login-form');
  if(existing && !document.body.hasAttribute('data-access-inline')) {
    existing.hidden=true;
    const button=document.createElement('button');button.type='button';button.className='primary-button';button.textContent=legacy?'Crear mi cuenta':'Elegir cómo iniciar sesión';
    const id=new URLSearchParams(location.search).get('curso');
    button.onclick=()=>window.YesemsAccess.open(id?{id_curso:id}:null);existing.before(button);
    if(legacy) { const intro=document.querySelector('.form-intro');if(intro)intro.textContent='Verifica tu correo y crea una contraseña propia de YES EMS para completar tu cuenta.'; }
    else { const intro=document.querySelector('.form-intro');if(intro)intro.textContent='Entra con tu contraseña, un código por correo o tu cuenta de Google.'; }
  }
})();
