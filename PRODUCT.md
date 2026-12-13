# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Principal: aspirantes a docente.** Personas que se preparan para el proceso de Ingreso a la Docencia 2027. Llegan desde la portada pública (`cursos.html`), se informan, se inscriben, pagan y estudian en el aula virtual a su ritmo, con acompañamiento durante el proceso. Es el público prioritario hoy.
- **Secundario: quienes preparan el examen CENEVAL (Acredita-Bach)** y **alumnos de cursos técnicos** (reparación de celulares, sublimación y diseño, corte y grabado láser, impresión 3D).
- **Administración de YES EMS.** Un equipo pequeño (hoy un administrador principal) que valida pagos, gestiona inscripciones, cursos, contenido del aula, seguimiento y constancias desde el panel administrativo.

## Product Purpose

YES EMS (Centro de capacitación y servicios educativos) vende y entrega programas de preparación y capacitación. El sistema cubre el recorrido completo: catálogo público → registro (correo y contraseña o Google) → inscripción → pago (efectivo, transferencia con comprobante o Mercado Pago) → aula virtual por módulos → exámenes → constancia. Para la administración, el panel es el centro de operación único: ahí se atienden pendientes, se validan pagos y se construyen los cursos.

Éxito: aspirantes que se inscriben y pagan sin fricción, avanzan el programa completo y obtienen su constancia; y una administración que resuelve sus pendientes diarios desde un solo lugar.

## Positioning

Lo que YES EMS puede decir con verdad y una academia vecina no necesariamente:

1. **Acompañamiento personal**: asesoría y seguimiento cercano durante todo el proceso, también por WhatsApp.
2. **Aula propia 24/7**: plataforma propia con módulos numerados, videos obligatorios, exámenes por módulo y examen final con constancia automática, no una plataforma genérica de terceros.
3. **Precio accesible**: programas completos a costo bajo, con pago en efectivo, transferencia o Mercado Pago.

## Operating Context

- Mercado: México (horario de Ciudad de México, montos en MXN, español es-MX).
- Contacto e inscripción por WhatsApp como canal principal de informes.
- Los aspirantes estudian en modalidad virtual, muchas veces desde el celular.
- La administración valida comprobantes de pago manualmente; el alumno no entra al aula hasta que su pago se aprueba.
- Publicado en Render: sitio estático `yesems-web.onrender.com` y API `yesems-sistema-1.onrender.com`.

## Capabilities and Constraints

- **Aula por módulos (decisión aprobada 2026-12-10):** curso → módulos → contenido numerado (1.1, 1.2…) → examen del módulo; bloqueo secuencial; videos de YouTube obligatorios (≥90 % visto); material de apoyo en imagen, PDF o enlace a Google Slides/Canva (no .pptx); aprobación mínima 80 %; banco de preguntas aleatorio; examen final de 20 preguntas y constancia automática. Solo la administración crea contenido.
- **Constancia:** requiere inscripción, pago completo confirmado, cumplimiento del plan académico y validación administrativa; nunca se entrega solo por pagar.
- **Cupos:** por decisión del titular no se limitan ni se muestran cupos. No reactivar límites sin una nueva solicitud.
- **Atención educativa** (solicitudes, asesorías, agenda) está planeada dentro del mismo panel admin, no como sistema aparte (ver `yesems-sistema/docs/PLAN_MAESTRO.md`).
- **Stack existente:** frontend en HTML, CSS y JavaScript sin framework (Vite solo para desarrollo; la escena 3D se compila aparte en `vendor/scene-3d.js`); backend Node/Express con PostgreSQL. Render ejecuta `npm run build` en el frontend: no quitar ese script.
- **Terminología:** la persona inscrita se llama **«docente»** en toda la interfaz (decisión del titular, resuelve D-01). No usar «alumno» ni «cliente» en textos visibles; los identificadores internos históricos pueden conservarse.
- **Abierto:** paleta institucional final (D-02), proveedor de correo (D-04), destino de respaldos productivos (D-05).

## Brand Commitments

- Nombre: **YES EMS**, «Capacitación y servicios educativos».
- Logo: `yesems-sistema/frontend/assets/yesems-logo.png` (león azul con el nombre).
- Campaña vigente: «Tu próximo paso: ser docente.» — Programa Integral de Preparación Ingreso a la Docencia 2027.
- Voz: cercana y motivadora en lo público, clara y directa en lo operativo; tuteo.

## Evidence on Hand

- Programa Ingreso a la Docencia 2027: inicio 19 de octubre de 2026, modalidad virtual, plataforma 24/7, 40 horas en plataforma, sábados de retroalimentación (24 oct 2026 a abril 2027). La tarifa de lanzamiento de $1,990 MXN terminó el 15 de octubre de 2026; la tarifa vigente se muestra como «Consultar».
- Cursos técnicos confirmados: $1,000 MXN, ~60 horas, sin fechas fijas (`yesems-sistema/docs/CURSOS_CONFIRMADOS.md`).
- WhatsApp de informes: 56 4866 6596.
- Bocetos aprobados del aula y del constructor: `yesems-sistema/docs/boceto-*.svg`.
- **No existen** testimonios, cifras de egresados, porcentajes de aprobación, prensa ni casos de éxito: no inventarlos.

## Product Principles

1. **El pendiente primero.** En la administración, lo que bloquea a un docente (un pago sin validar, una constancia por autorizar) se ve y se resuelve antes que cualquier estadística.
2. **Nunca prometer de más.** Precios, fechas, cupos y constancias se muestran solo como están confirmados; ante la duda, «Consultar».
3. **El docente avanza con claridad.** En cada momento sabe qué sigue: qué falta pagar, qué módulo se abre, qué necesita para su constancia.
4. **Cercanía humana visible.** El acompañamiento personal y el WhatsApp son parte del producto, no un pie de página.
5. **Pensado para el celular.** El aspirante se informa, paga y estudia desde el teléfono; ningún flujo principal puede depender del escritorio.
