---
name: YES EMS
description: Capacitación y servicios educativos; preparación para el Ingreso a la Docencia 2027.
colors:
  navy: "#0d3d59"
  night: "#071f35"
  night-deep: "#06152d"
  ocean-blue: "#176b87"
  ocean-blue-deep: "#10546c"
  sky-teal: "#2495a7"
  admin-gold: "#f5b942"
  chapter-mint: "#c4eea0"
  highlight-yellow: "#f5d75c"
  pass-paper: "#eff9f5"
  pass-ink: "#12504d"
  ink: "#17233d"
  muted: "#62708a"
  line: "#dbe4ec"
  soft: "#f3f7fa"
  admin-canvas: "#eef3f7"
  white: "#ffffff"
  danger: "#b42318"
  success: "#177447"
  warning-ink: "#805900"
typography:
  display:
    fontFamily: "Montserrat, sans-serif"
    fontSize: "clamp(2.7rem, 5.5vw, 5rem)"
    fontWeight: 800
    lineHeight: 1.04
    letterSpacing: "-0.065em"
  headline:
    fontFamily: "Montserrat, sans-serif"
    fontSize: "clamp(1.65rem, 3vw, 2.45rem)"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.04em"
  title:
    fontFamily: "Montserrat, sans-serif"
    fontSize: "1.2rem"
    fontWeight: 700
    lineHeight: 1.35
  body:
    fontFamily: "Open Sans, Arial, sans-serif"
    fontSize: "0.92rem"
    fontWeight: 400
    lineHeight: 1.7
  label:
    fontFamily: "Montserrat, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 700
    letterSpacing: "0.13em"
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  card: "20px"
  hero: "28px"
  pill: "999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "6": "24px"
  "8": "32px"
  "12": "48px"
components:
  button-primary:
    backgroundColor: "{colors.ocean-blue}"
    textColor: "{colors.white}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "12px 16px"
  button-primary-hover:
    backgroundColor: "{colors.ocean-blue-deep}"
  button-chapter-cta:
    backgroundColor: "{colors.chapter-mint}"
    textColor: "#102b2b"
    rounded: "{rounded.pill}"
    padding: "8px 8px 8px 20px"
    height: "60px"
  button-chapter-secondary:
    backgroundColor: "rgb(255 255 255 / 4%)"
    textColor: "#e3f0f4"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "52px"
  button-public-nav:
    backgroundColor: "transparent"
    textColor: "{colors.navy}"
    rounded: "{rounded.pill}"
    padding: "10px 16px"
    height: "44px"
  button-header-action:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ocean-blue}"
    rounded: "11px"
    padding: "10px 16px"
    height: "44px"
  input:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 15px"
    height: "48px"
  card-course:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "25px"
  card-admin:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "22px"
  chapter-pass:
    backgroundColor: "{colors.pass-paper}"
    textColor: "{colors.pass-ink}"
    rounded: "{rounded.lg}"
    padding: "25px 28px 17px"
  badge:
    rounded: "{rounded.pill}"
    padding: "6px 10px"
---

# Design System: YES EMS

## Overview

**Creative North Star: "El siguiente capítulo"**

YES EMS se diseña como un pase hacia el futuro del docente. La portada vive de noche: un azul marino profundo con una retícula tenue, sobre el que flota una tarjeta clara (el pase «2027») rodeada de figuras 3D brillantes. Todo apunta hacia adelante: titulares enormes y apretados, un subrayado amarillo que firma la palabra clave y un botón verde menta que invita a dar el paso. El tono es optimista y con impulso, nunca solemne.

La misma noche azul organiza la administración y el panel del docente (`panel-modern.css`, con acento menta), pero ahí el impulso se convierte en claridad: el menú lateral oscuro sostiene un lienzo claro y frío, con tarjetas que flotan sobre sombras amplias y suaves. El encabezado del panel repite la escena 3D como recordatorio de marca; el resto es trabajo, tablas y pendientes que se leen de un vistazo.

Se rechaza explícitamente el aspecto de trámite de gobierno, lo escolar infantil (colores de primaria, caricaturas, estilo de libro de texto), las portadas blancas genéricas y el exceso de efectos: el 3D y los brillos son acento y nunca tapan el contenido ni distraen en lo operativo.

**Key Characteristics:**
- Noche azul profunda como base de marca; superficies claras que flotan encima.
- Titulares Montserrat extrabold con tracking negativo; cuerpo Open Sans legible.
- Un acento por superficie: verde menta y amarillo en lo público, dorado en lo administrativo.
- Profundidad elevada: sombras amplias y difusas, tarjetas que parecen flotar.
- Figuras 3D (Three.js) como firma, solo en el encabezado de cada superficie.

## Colors

Una noche azul con destellos: marinos profundos dominan, los azules océano hacen el trabajo y un solo acento cálido o fresco marca lo importante.

### Primary
- **Azul océano** (#176b87): acción principal en todo el sistema (botones primarios, enlaces, foco de inputs, iconos activos). Su variante **Azul océano profundo** (#10546c) es el estado hover.
- **Marino** (#0d3d59): titulares y texto de marca sobre fondos claros; inicio de los degradados del panel.

### Secondary
- **Verde menta del capítulo** (#c4eea0): acento de la portada pública: botón principal de campaña, palabra destacada del titular, etiquetas sobre la noche.
- **Dorado administrativo** (#f5b942): acento del panel admin: sección activa del menú, nombre del administrador, barras de tendencia, indicador de pago.

### Tertiary
- **Amarillo de firma** (#f5d75c): solo el subrayado manuscrito bajo la palabra clave del titular y el foco visible dentro de la portada oscura.
- **Turquesa cielo** (#2495a7): degradados y brillos fríos (luz de relleno de la escena 3D, barras de reportes).

### Neutral
- **Noche** (#071f35) y **Noche profunda** (#06152d): fondo de la portada y del pie del sitio.
- **Papel del pase** (#eff9f5) con **Tinta del pase** (#12504d): la tarjeta flotante de la campaña.
- **Tinta** (#17233d) para texto, **Gris apagado** (#62708a) para texto secundario, **Línea** (#dbe4ec) para bordes, **Suave** (#f3f7fa) y **Lienzo admin** (#eef3f7) como fondos claros.
- Estados: **Peligro** (#b42318), **Éxito** (#177447), **Advertencia** (#805900), cada uno con su fondo suave en `tokens.css`.

### Named Rules
**The One Accent Rule.** Cada superficie usa un solo acento de interfaz: verde menta (con su subrayado amarillo) en lo público y en el panel del docente, dorado en lo administrativo. Botones, etiquetas y estados activos nunca mezclan ambos; solo la escena 3D puede incluir un toque del otro tono.

**The Night Cover Rule.** La portada pública siempre abre sobre la noche azul; las superficies claras flotan encima, nunca la reemplazan.

## Typography

**Display Font:** Montserrat (sans-serif), en pesos 700 y 800, con tracking negativo que aprieta los titulares hasta que se sienten como un cartel.
**Body Font:** Open Sans (Arial, sans-serif), abierta y legible para textos largos, formularios y tablas.

### Hierarchy
- **Display** (800, clamp(2.7rem, 5.5vw, 5rem), interlineado 1.04, tracking -0.065em): titular de campaña en la portada. Una vez por página.
- **Headline** (800, clamp(1.65rem, 3vw, 2.45rem), interlineado 1.2, tracking -0.04em): títulos de sección y de cada vista del panel.
- **Title** (700, 1.2rem, interlineado 1.35): nombre de curso en tarjetas, títulos de tarjetas del panel.
- **Body** (400, 0.92rem a 1rem, interlineado 1.7, máximo ~490–520px de medida en textos de campaña): descripciones, ayudas y contenido.
- **Label** (Montserrat 700, 0.75rem, tracking 0.13em, MAYÚSCULAS): etiquetas sobre titulares («eyebrow»), encabezados de tabla, categorías.

### Named Rules
**The Poster Headline Rule.** Los titulares grandes siempre llevan tracking negativo (-0.04em o más apretado); un titular Montserrat con tracking neutro se ve genérico.

## Layout

- Contenedores centrados: portada a ~1164px de contenido, catálogo a 1220px, panel admin a 1500px.
- Portada en dos columnas (texto 1.45fr, tarjeta 1fr) que se apilan bajo 700px.
- Panel admin: menú lateral fijo de 252px desde 1100px; debajo, menú desplegable.
- Ritmo de espaciado en múltiplos de 4px (4, 8, 12, 16, 24, 32, 48); respiración generosa en la portada (54px arriba y abajo del bloque principal).
- Cortes observados: 640–650px (celular), 700px (portada a una columna), 760–800px (formularios y acceso), 900px (encabezado del panel apilado), 1000px y 1100px (menú lateral fijo).

## Elevation & Depth

Profundidad elevada y flotante: las superficies claras se separan del fondo con sombras amplias y difusas teñidas de marino, nunca con sombras negras duras.

**Shadow Vocabulary:**
- `0 2px 8px rgb(13 61 89 / 8%)` (shadow-sm): bandejas y elementos pequeños.
- `0 8px 24px rgb(13 61 89 / 10%)` (shadow-md): tarjetas de curso y barra superior.
- `0 20px 48px rgb(13 61 89 / 16%)` (shadow-lg): diálogos y elementos destacados.
- `0 1px 2px rgb(13 61 89 / 5%), 0 8px 28px -10px rgb(13 61 89 / 16%)` (admin-card): tarjetas del panel; al pasar el cursor sube a `0 22px 44px -16px rgb(13 61 89 / 28%)`.
- `drop-shadow(0 34px 38px rgb(0 0 0 / 42%)) drop-shadow(0 8px 12px rgb(0 0 0 / 22%))` (chapter-pass): la tarjeta «2027» sobre la noche; va en el contenedor porque la máscara de las muescas recortaría un box-shadow.

### Named Rules
**The Floating Card Rule.** Toda tarjeta clara flota: sombra amplia y difusa, y al pasar el cursor se eleva 2–6px. Nada se apoya plano sobre el fondo.

## Shapes

Esquinas suavemente redondeadas que crecen con el tamaño del objeto: 8px en botones e inputs, 11–12px en acciones de la barra superior y tarjetas de curso, 16px en la tarjeta del pase y diálogos, 20px en tarjetas del panel, 28px en el encabezado del panel, y píldora completa para insignias y chips. Bordes finos de 1px en color Línea; la tarjeta del pase gira 2° y se endereza al pasar el cursor.

## Components

### Buttons
Directos y con peso: texto Montserrat 700, nunca en mayúsculas sostenidas.
- **Primario:** Azul océano con texto blanco, esquinas de 8px; hover a Azul océano profundo. En el panel lleva un degradado de turquesa a marino y una sombra azul suave.
- **CTA del capítulo:** píldora verde menta de 60px con texto #0d2a24, ícono SVG de WhatsApp a la izquierda y una flecha SVG dentro de un círculo marino (#0b2f3f) a la derecha; sombra neutra con desplazamiento (nunca halo de color). Hover más claro (#d4f7b6), se eleva 2px y la flecha se desplaza en diagonal.
- **Secundario del capítulo:** píldora de 52px con contorno blanco al 24 % y chevron SVG; hover con contorno y texto verde menta.
- **Navegación pública:** enlaces de texto en píldora sin borde; hover y activo con tinte #eaf3f6 / #e3f0f4. «Iniciar sesión» es la única acción rellena (azul océano, píldora, ícono SVG). Solo íconos SVG, nunca flechas de texto.
- **Acción de barra superior (panel):** blanco con borde #d6e3eb, texto azul océano, 44px de alto, esquinas de 11px; la variante primaria se rellena de azul océano.
- **Deshabilitado:** opacidad 0.65 y cursor de espera.
- **Foco:** anillo de 3px #2684ff con 3px de separación (amarillo #f5d75c dentro de la portada oscura).

### Inputs
48px de alto, borde Línea de 1px, esquinas de 8px, texto Tinta. En foco, borde azul océano y halo `0 0 0 3px rgba(23,107,135,.13)`. Los mensajes de error van en Peligro bajo el campo.

### Badges
Píldoras de 6px 10px, texto 0.75rem en 700, con un punto de 6px del color del estado: éxito, advertencia, peligro e información, cada uno con su fondo suave.

### Cards
- **Tarjeta de curso:** blanca, esquinas de 12px, 25px de relleno, categoría en Label azul y precio en Montserrat 800.
- **Tarjeta del panel:** blanca translúcida con desenfoque, esquinas de 20px, sombra admin-card; los indicadores llevan un ícono de 48px con degradado propio y el número en Montserrat 800 a 2rem.

### Navigation
- **Menú lateral del panel:** degradado nocturno (#05223a → #041726) con brillos turquesa y dorado; enlaces de 44px; la sección activa lleva fondo dorado translúcido y una barra dorada luminosa a la izquierda.
- **Barra superior:** fija, blanca translúcida con desenfoque, marca con logo de 56px y acciones a la derecha.

### Chapter Pass (componente de firma)
La tarjeta clara que anuncia la campaña sobre la noche: papel #eff9f5, tinta #12504d, año enorme en Montserrat 800 con tracking -0.09em, fecha de inicio en un calendario pequeño y la inversión en un bloque marino. Es un boleto: muescas laterales a la altura de la línea punteada (máscara CSS, --notch-y), sombra como drop-shadow en .docencia-stage, brillo de laminado que sigue al puntero y una inclinación 3D suave (--tilt-x/--tilt-y) sobre su giro de 2°. Ningún rótulo baja de 11px.

### 3D Scene (componente de firma)
Figuras de vidrio y metal pulido (icosaedro facetado con anillo, nudo, cubo redondeado, esferas, octaedro y una órbita) que flotan y reaccionan suavemente al cursor. Usa los colores de la superficie (dorado en el panel, verde menta y amarillo en la portada). Fuente en `yesems-sistema/frontend/src/scene-3d.js` (paneles, `data-scene-3d="admin"` y `data-scene-3d="docente"`) y `src/docencia-3d.js` (portada, `data-docencia-3d`); se pausa fuera de pantalla y queda quieta con movimiento reducido.

En la portada la escena se ancla a la tarjeta: mide su posición y coloca cada figura en coordenadas de pantalla, así nunca queda cortada. Usa dos lienzos con la misma cámara, uno detrás de la tarjeta y otro delante: la órbita elíptica rodea la tarjeta y su mitad cercana (con dos cuentas) cruza por delante, igual que el cubo pequeño y el punto. Se compila con `npm run build:3d` a `vendor/scene-3d.js`, que se commitea.

## Do's and Don'ts

### Do:
- **Do** abrir la portada pública sobre Noche (#071f35) con superficies claras flotando encima.
- **Do** usar un solo acento de interfaz por superficie: Verde menta (#c4eea0) en lo público, Dorado administrativo (#f5b942) en el panel.
- **Do** apretar los titulares Montserrat con tracking negativo (-0.04em a -0.065em).
- **Do** elevar las tarjetas con sombras difusas teñidas de marino y un ligero ascenso al pasar el cursor.
- **Do** limitar la escena 3D al encabezado de la superficie y respetar `prefers-reduced-motion`.
- **Do** usar las variables de `tokens.css` (colores, radios, espaciado, `--ease` cubic-bezier(.22,1,.36,1)) en lugar de valores sueltos.

### Don't:
- **Don't** darle aspecto de trámite de gobierno: nada de grises burocráticos, sellos ni formularios oficiales.
- **Don't** usar estética escolar infantil: colores de primaria, caricaturas o estilo de libro de texto.
- **Don't** convertir la portada en una página blanca genérica.
- **Don't** dejar que el 3D o los brillos tapen texto, compitan con los pendientes del panel o aparezcan en tablas y formularios.
- **Don't** mezclar Verde menta y Dorado como acentos de interfaz (botones, etiquetas, estados activos) en la misma pantalla.
- **Don't** usar sombras negras duras ni tarjetas planas sin elevación.
