# Auditoría de CSP y cabeceras — S1-03b

## Alcance revisado

El backend Express expone la API, mientras que el sitio estático está publicado aparte en `https://yesems-web.onrender.com`. El repositorio no contiene un `render.yaml` ni una configuración de headers del sitio estático; las cabeceras agregadas a Express solo afectan respuestas de la API y no protegen los documentos HTML del frontend.

## Inventario de recursos del frontend

| Tipo | Recursos observados | Implicación para CSP |
|---|---|---|
| Scripts | Archivos propios; Google Identity (`accounts.google.com/gsi/client`); scripts inline en páginas y scripts añadidos dinámicamente. | Una política `script-src` estricta requiere inventario página por página y retirar inline o usar nonces/hashes. |
| Estilos | CSS local, Google Fonts y bloques `<style>` inline. | `style-src` requiere retirar inline o usar hashes/nonces; `fonts.googleapis.com` y `fonts.gstatic.com` son dependencias funcionales. |
| Conexiones | API `https://yesems-sistema-1.onrender.com`; Google Identity; carga de recursos de terceros. | `connect-src` debe permitir únicamente los destinos confirmados por cada flujo. |
| Imágenes | Mismo origen, miniaturas `https://img.youtube.com` y recursos de cursos/archivos servidos por la API o Cloudinary. | `img-src` requiere confirmar los formatos/orígenes de archivos que entrega el backend. |
| Marcos/documentos | El panel de aula presenta materiales con `iframe`; los recursos pueden incluir PDFs/documentos almacenados externamente. | `frame-src` no debe restringirse hasta identificar los hosts y probar cada tipo de material. |
| Formularios/navegación | Formularios hacia la API, Google Identity y enlaces externos institucionales/WhatsApp/Mercado Pago. | Definir `form-action`, `frame-ancestors` y `navigate-to` requiere probar los flujos de autenticación y pago. |

## Cambios de esta etapa

- La API ahora envía `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `X-Permitted-Cross-Domain-Policies` y `Permissions-Policy`.
- En producción se envía HSTS por seis meses, sin `includeSubDomains` hasta auditar todos los subdominios.
- No se instaló Helmet ni se activó CSP en la API: Express no sirve el HTML y una política report-only en respuestas JSON no observa las páginas estáticas reales.
- No se aplicó CSP al frontend porque aún falta configurar y verificar los headers en el servicio estático de Render. Forzarla desde aquí daría una falsa sensación de cobertura y puede romper Google Identity, estilos inline, recursos educativos o pagos.

## Pendiente para cerrar CSP

1. Confirmar acceso/configuración del Static Site de Render que publica `yesems-web.onrender.com`.
2. Configurar CSP en modo report-only allí (y un endpoint o mecanismo visible para recoger reportes).
3. Probar acceso normal, registro/login con Google y correo, catálogo, documentos del aula, cargas, pagos y panel admin.
4. Resolver violaciones legítimas; entonces evaluar CSP de aplicación y endurecerla gradualmente.
