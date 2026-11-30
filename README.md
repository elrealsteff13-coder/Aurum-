# Aurum · Finanzas personales
Vite + TypeScript. Datos solo en el navegador (IndexedDB + respaldo localStorage); sin nube.

    npm install
    npm run dev      # desarrollo
    npm run build    # genera dist/

## Vercel
Sube estos archivos a la RAÍZ del repo (package.json debe verse en la página principal de GitHub).
Vercel detecta Vite solo: Framework Preset "Vite", Build `npm run build`, Output `dist`.

## Portada de presentación
Al abrir el sitio se ve primero una portada (`#landing` en `index.html`, estilos en `src/landing.css`, lógica en `src/landing.ts`). El botón "Entrar a Aurum" muestra la app actual (la URL pasa a `#app`); dentro de la app, el botón "Portada" vuelve a ella. La portada no lee ni escribe datos: IndexedDB y localStorage siguen funcionando exactamente igual.
Tipografías: Space Grotesk y Manrope (Google Fonts, enlazadas en `index.html`).

## Asistente Aurum (chat de ayuda local)
Botón flotante de ayuda (abajo a la derecha, dentro de la app) que abre un chat. Es 100 % local y gratuito: sin APIs, claves, servidores ni servicios externos; no envía nada por internet.
- `src/assistant-engine.ts`: reconocimiento de preguntas (palabras clave, sinónimos, intenciones), base de conocimiento sobre las funciones reales de Aurum y cálculos con datos.
- `src/assistant.ts` y `src/assistant.css`: interfaz del chat (ventana, sugerencias, minimizar/cerrar, interruptor de datos).
- Interruptor **“Usar mis datos financieros”** (apagado por defecto): apagado, el asistente solo explica la app y no lee tus datos; encendido, responde con tus gastos, ingresos, balance, presupuestos y metas, calculados en tu dispositivo.
- `src/main.ts` solo recibe 2 líneas: importar el asistente y exponer el estado en modo lectura (`window.__aurum`).
- Si cambian las categorías en `main.ts`, actualiza las listas `EXP`/`INC` al inicio de `assistant-engine.ts`.

## Temas (Oscuro, Blanco, Rosado, Rojo)
- `src/themes.css`: todas las variables de color de cada tema (`<html data-theme="...">`; sin atributo = Oscuro, el estilo original). El resto de los `.css` solo usa esas variables.
- `src/themes.ts`: selector, guardado en `localStorage` (`aurum-theme`) y transición suave. Un script al inicio de `index.html` aplica el tema guardado antes de pintar (sin parpadeo).
- Selector: Ajustes → Apariencia, círculos en la barra lateral (escritorio) y en la portada.
- Para ajustar un tema, edita solo su bloque en `themes.css`.

## Notificaciones y pagos próximos
- `src/notifications.ts`: calcula las alertas con los datos reales y dibuja la campana, el panel y la tarjeta de pagos. `src/notifications.css`: estilos (usan las variables de tema).
- Se guardan en `S.alerts` y `S.bills` (junto al resto de los datos y en el export JSON). Cada alerta tiene una clave única (`S.alerts.seen`), así no se repite al recargar.
- Presupuestos del mes actual: aviso al llegar al 80% y otro al superar el límite (si salta directo al exceso, solo avisa el exceso).
- Ahorro: más que el mes anterior (ambos meses con ingresos y gastos), meta a un 10% o menos y meta alcanzada.
- Pagos próximos (Presupuestos → Pagos próximos): el usuario registra nombre, fecha y repetición (una vez, cada mes, cada año); se avisa 3 días antes (`REMIND_DAYS`), el día del vencimiento y si venció. “Pagado” adelanta la fecha o retira el pago.
