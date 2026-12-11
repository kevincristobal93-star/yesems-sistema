/* Avisos (toasts) y diálogos de confirmación propios. Sustituyen alert(), confirm() y prompt(). */
(function () {
  const ICONS = {
    success: '<path d="M20 6 9 17l-5-5"/>',
    error: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4m0 4h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4m0-4h.01"/>',
    warning: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
  };
  const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  let region;
  function toastRegion() {
    if (region?.isConnected) return region;
    region = el('div', 'ui-toast-region');
    region.setAttribute('aria-live', 'polite');
    document.body.append(region);
    return region;
  }

  /** Muestra un aviso temporal. type: 'success' | 'error' | 'info'. */
  function toast(text, type = 'info', { duration } = {}) {
    const kind = ICONS[type] ? type : 'info';
    const item = el('div', `ui-toast ui-toast--${kind}`);
    item.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    item.innerHTML = icon(kind);
    const close = el('button', 'ui-toast-close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Cerrar aviso');
    close.innerHTML = icon('close');
    item.append(el('p', 'ui-toast-text', String(text || 'Ocurrió un error inesperado.')), close);
    toastRegion().append(item);
    const remove = () => { item.classList.add('is-leaving'); setTimeout(() => item.remove(), 200); };
    close.addEventListener('click', remove);
    const timer = setTimeout(remove, duration ?? (kind === 'error' ? 8000 : 4500));
    item.addEventListener('mouseenter', () => clearTimeout(timer), { once: true });
    item.addEventListener('mouseleave', () => setTimeout(remove, 2500), { once: true });
    return item;
  }

  /**
   * Pide confirmación en un diálogo modal. Resuelve true al confirmar y false al cancelar.
   * requireText: si se indica, el botón solo se habilita al escribir ese texto exacto.
   */
  function confirm({ title = '¿Confirmas esta acción?', message = '', confirmText = 'Confirmar', cancelText = 'Cancelar', danger = false, requireText } = {}) {
    return new Promise((resolve) => {
      const returnFocus = document.activeElement;
      const dialog = el('dialog', `ui-dialog${danger ? ' ui-dialog--danger' : ''}`);
      const titleId = `ui-dialog-title-${Date.now()}`;
      dialog.setAttribute('aria-labelledby', titleId);
      const head = el('div', 'ui-dialog-head');
      const badge = el('span', 'ui-dialog-icon');
      badge.innerHTML = icon(danger ? 'warning' : 'info');
      const heading = el('h2', 'ui-dialog-title', title);
      heading.id = titleId;
      head.append(badge, heading);
      dialog.append(head);
      if (message) dialog.append(el('p', 'ui-dialog-message', message));

      let input;
      if (requireText !== undefined) {
        const label = el('label', 'ui-dialog-label');
        label.append('Escribe ', el('strong', '', requireText), ' para continuar');
        input = el('input', 'ui-dialog-input');
        input.type = 'text';
        input.autocomplete = 'off';
        input.spellcheck = false;
        label.append(input);
        dialog.append(label);
      }

      const actions = el('div', 'ui-dialog-actions');
      const cancel = el('button', 'ui-button is-ghost', cancelText);
      const accept = el('button', `ui-button ${danger ? 'is-danger' : 'is-primary'}`, confirmText);
      cancel.type = accept.type = 'button';
      actions.append(cancel, accept);
      dialog.append(actions);

      if (input) {
        accept.disabled = true;
        input.addEventListener('input', () => { accept.disabled = input.value !== requireText; });
        input.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !accept.disabled) finish(true); });
      }

      let done = false;
      function finish(result) {
        if (done) return;
        done = true;
        dialog.close();
        dialog.remove();
        if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
        resolve(result);
      }
      cancel.addEventListener('click', () => finish(false));
      accept.addEventListener('click', () => finish(true));
      dialog.addEventListener('cancel', (event) => { event.preventDefault(); finish(false); });
      dialog.addEventListener('click', (event) => { if (event.target === dialog) finish(false); });

      document.body.append(dialog);
      dialog.showModal();
      (input || (danger ? cancel : accept)).focus();
    });
  }

  window.UI = Object.freeze({ toast, confirm });
})();
