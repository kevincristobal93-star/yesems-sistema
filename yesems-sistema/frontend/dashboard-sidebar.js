(() => {
  const admin = !!document.getElementById('admin-menu');
  const drawer = document.getElementById(admin ? 'admin-menu' : 'student-drawer');
  if (!drawer) return;
  const button = document.getElementById(admin ? 'menu-button' : 'student-menu-button');
  const close = document.getElementById(admin ? 'close-menu-button' : 'close-student-menu');
  const overlay = document.getElementById(admin ? 'menu-overlay' : 'student-menu-overlay');
  const desktop = matchMedia('(min-width:1100px)');
  button.setAttribute('aria-controls', drawer.id);
  drawer.setAttribute('aria-label', admin ? 'Navegación administrativa' : 'Navegación del docente');
  const brand = document.createElement('a');
  brand.className = 'sidebar-brand';
  brand.href = admin ? './admin.html' : './panel.html';
  brand.innerHTML = `<img src="./assets/yesems-logo.png" alt="YES EMS"><span><small>Panel YES EMS</small>${admin ? 'Administración' : 'Docente'}</span>`;
  drawer.prepend(brand);
  const nav = drawer.querySelector('nav');
  if (admin) {
    const aula = nav.querySelector('a[href="./admin-aula.html"]');
    if (aula) aula.href = '#aula-prioridad';
  }
  if (!admin) {
    document.querySelectorAll('a[href="./catalogo-alumno.html"]').forEach(link => {
      link.href = './panel.html?vista=cursos';
      if (nav.contains(link)) link.textContent = 'Mis cursos';
    });
    const aula = document.createElement('a'); aula.href='#mi-aula'; aula.textContent='Aula virtual y materiales';nav.append(aula);
    const courses = nav.querySelector('a[href="#mis-inscripciones"]');
    if(courses) courses.textContent='Inscripciones, pagos y constancias';
  }
  // Íconos propios de cada sección del docente (trazos de 24px).
  const STUDENT_ICONS = {
    './panel.html': '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    '#mi-aula': '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="m10 8.5 4.5 2.5-4.5 2.5z"/><path d="M8 21h8"/>',
    './panel.html?vista=cursos': '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
    '#mis-inscripciones': '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
    './configuracion.html': '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    perfil: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  };  // Íconos de contorno del menú administrativo, mismo trazo que los del docente.
  const ADMIN_ICONS = {
    '#resumen': STUDENT_ICONS['./panel.html'],
    '#reportes': '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
    '#pagos': '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
    '#inscripciones': '<rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 2h6v4H9zM9 11h6M9 15h4"/>',
    '#constancias': '<circle cx="12" cy="9" r="6"/><path d="m8.5 14-1.5 8 5-3 5 3-1.5-8"/>',
    '#cursos': STUDENT_ICONS['./panel.html?vista=cursos'],
    '#aula-prioridad': STUDENT_ICONS['#mi-aula'],
    '#seguimiento': '<path d="M10 6h11M10 12h11M10 18h11"/><path d="m3 6 1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/>',
    '#equipo': '<path d="M12 3 5 6v5c0 4.4 3 8.3 7 9.6 4-1.3 7-5.2 7-9.6V6l-7-3Z"/><circle cx="12" cy="10" r="2.2"/><path d="M8.6 15.6c.8-1.4 2-2.1 3.4-2.1s2.6.7 3.4 2.1"/>',
    '#respaldos': '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  };
  const links = [...nav.querySelectorAll('a')];
  const groups = admin ? [
    ['General', ['#resumen','#reportes']],
    ['Operación diaria', ['#pagos','#inscripciones','#constancias']],
    ['Cursos y contenido', ['#cursos','#aula-prioridad','#seguimiento']],
    ['Sistema', ['#equipo','#respaldos']],
  ] : [
    ['General', ['./panel.html']],
    ['Contenidos', ['#mi-aula','./panel.html?vista=cursos']],
    ['Mi formación', ['#mis-inscripciones']],
    ['Mi cuenta', ['./configuracion.html']],
  ];
  for (const [title, hrefs] of groups) {
    const label = document.createElement('p'); label.className='sidebar-group'; label.textContent=title; nav.append(label);
    for (const href of hrefs) {
      const link = links.find(item => item.getAttribute('href') === href);
      if (!link) continue;
      const own = (admin ? ADMIN_ICONS : STUDENT_ICONS)[href];
      if (own) link.querySelector('svg')?.remove();
      if (!link.querySelector('svg')) link.insertAdjacentHTML('afterbegin',`<svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true">${own || '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 13h8M8 17h4"/>'}</svg>`);
      nav.append(link);
    }
  }
  let opened = false;
  function setOpen(value, restore=false) {
    opened = value && !desktop.matches;
    drawer.classList.toggle('open',opened);
    drawer.setAttribute('aria-hidden',String(!desktop.matches && !opened));
    drawer.inert = !desktop.matches && !opened;
    overlay.hidden = !opened;
    button.setAttribute('aria-expanded',String(opened));
    document.body.classList.toggle('sidebar-open',opened);
    document.body.classList.remove('menu-open');
    if(opened) close.focus();
    else if(restore && !desktop.matches) button.focus();
  }
  // Captura para sustituir los controladores antiguos sin afectar las acciones del panel.
  for(const [target,value] of [[button,true],[close,false],[overlay,false]]) {
    target.addEventListener('click',event=>{event.stopImmediatePropagation();setOpen(value,!value)},true);
  }
  function active(link) {
    links.forEach(item=>{item.classList.toggle('active',item===link);item.removeAttribute('aria-current')});
    if(link) link.setAttribute('aria-current',link.hash ? 'location' : 'page');
  }
  const main = document.querySelector('main');
  const views = admin ? {
    resumen: ['Resumen', '.admin-hero,.metrics,.admin-inbox'],
    reportes: ['Reportes', '#reportes'],
    aula: ['Aula virtual', '#aula-prioridad'],
    cursos: ['Cursos y disponibilidad', '#cursos'],
    seguimiento: ['Sesiones y avance', '#seguimiento'],
    inscripciones: ['Inscripciones', '#inscripciones'],
    pagos: ['Pagos por validar', '#pagos'],
    constancias: ['Constancias', '#constancias'],
    equipo: ['Administradores', '#equipo'],
    respaldos: ['Respaldos y recuperación', '#respaldos'],
  } : {
    resumen: ['Mi resumen', '.welcome,.quick-summary,.student-journey,.featured-section,.activity-section,#complete-enrollment-banner,#course-deadline-alerts'],
    aula: ['Mi aula virtual', '#mi-aula'],
    cursos: ['Mis cursos', '#teacher-catalog'],
    inscripciones: ['Inscripciones, pagos y constancias', '#mis-inscripciones'],
    perfil: ['Mi perfil', '.dashboard-grid'],
  };
  const aliases = {'aula-prioridad':'aula','mi-aula':'aula','mis-inscripciones':'inscripciones'};
  const title = document.createElement('h1'); title.className='dashboard-view-title';title.tabIndex=-1;
  main.prepend(title);
  const waiting = document.createElement('p');waiting.className='dashboard-view-waiting';waiting.setAttribute('role','status');
  waiting.textContent='Preparando esta sección…';title.after(waiting);
  const linkViews = new Map();
  function routeURL(view) {
    const url = new URL(location.href);url.hash='';url.searchParams.set('vista',view);return url;
  }
  for (const link of links) {
    const href=link.getAttribute('href');
    const key=href.startsWith('#') ? (aliases[href.slice(1)] || href.slice(1)) : (!admin && href==='./panel.html' ? 'resumen' : !admin && href==='./panel.html?vista=cursos' ? 'cursos' : null);
    if (key && views[key]) {linkViews.set(link,key);link.href=routeURL(key).href;}
  }
  if(!admin){
    const profile=document.createElement('a');profile.innerHTML=`<svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true">${STUDENT_ICONS.perfil}</svg>Mi perfil`;profile.href=routeURL('perfil').href;
    nav.querySelector('a[href="./configuracion.html"]').before(profile);links.push(profile);linkViews.set(profile,'perfil');
  }
  let current='resumen';
  function renderView(focus=false) {
    const [name,selector]=views[current];
    const sections=[...main.children].filter(el=>el.tagName==='SECTION');
    let count=0;
    for(const section of sections){
      const visible=section.matches(selector);
      section.classList.toggle('dashboard-view-hidden',!visible);
      if(visible){count++;section.classList.add('is-visible');}
    }
    title.textContent=name;
    waiting.hidden=count>0;
    main.dataset.view=current;
    document.title=`YES EMS | ${admin?'Administración':'Docente'} · ${name}`;
    active([...linkViews].find(([,view])=>view===current)?.[0]);
    if(focus){title.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});}
  }
  function readRoute(focus=false){
    const hash=location.hash.slice(1);
    const value=hash ? (aliases[hash] || hash) : new URL(location.href).searchParams.get('vista');
    current=Object.hasOwn(views,value) ? value : 'resumen';
    if(hash || (value && !Object.hasOwn(views,value))) history.replaceState(null,'',routeURL(current));
    renderView(focus);
  }
  function navigate(view){
    if(view!==current || location.hash){history.pushState(null,'',routeURL(view));}
    current=view;setOpen(false);renderView(true);
  }
  // Intercepta también los atajos del resumen; Ctrl/clic y enlaces externos se conservan.
  document.addEventListener('click',event=>{
    const link=event.target.closest('a[href]');
    if(!link || event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || link.target || link.hasAttribute('download'))return;
    const url=new URL(link.href,location.href);
    if(url.origin!==location.origin || url.pathname!==location.pathname)return;
    const value=url.hash ? (aliases[url.hash.slice(1)] || url.hash.slice(1)) : url.searchParams.get('vista');
    if(!Object.hasOwn(views,value))return;
    event.preventDefault();event.stopImmediatePropagation();navigate(value);
  },true);
  // El aula y el aviso de perfil se crean tras las respuestas de la API.
  new MutationObserver(()=>renderView()).observe(main,{childList:true});
  window.addEventListener('popstate',()=>readRoute(true));
  window.addEventListener('hashchange',()=>readRoute(true));
  desktop.addEventListener('change',()=>setOpen(false));
  document.addEventListener('keydown',event=>{
    if(!opened)return;
    if(event.key==='Escape'){event.stopImmediatePropagation();setOpen(false,true)}
    if(event.key==='Tab'){
      const items=[...drawer.querySelectorAll('a[href],button')].filter(el=>el.getClientRects().length);
      const first=items[0],last=items[items.length-1];
      if(event.shiftKey && document.activeElement===first){event.preventDefault();last.focus()}
      else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first.focus()}
      event.stopImmediatePropagation();
    }
  },true);
  setOpen(false);readRoute();
})();
