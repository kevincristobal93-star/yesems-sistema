# Frontend YES EMS

Páginas HTML, CSS y JavaScript sin framework ni paso de compilación. Cada página carga
`tokens.css` (variables de diseño) y `ui-feedback.js` (avisos y diálogos de confirmación).

## Desarrollo

```bash
npm install
npm run dev    # servidor local con recarga
npm run lint   # revisión estática con oxlint
```

## Avisos y confirmaciones

No uses `alert()`, `confirm()` ni `prompt()`. Usa en su lugar:

```js
UI.toast('Cambios guardados.', 'success');           // success | error | info
if (!await UI.confirm({ title: '¿Eliminar?', message: '...', danger: true })) return;
// Para acciones irreversibles, exige escribir un texto exacto:
await UI.confirm({ title: '¿Eliminar módulo?', danger: true, requireText: modulo.titulo });
```
