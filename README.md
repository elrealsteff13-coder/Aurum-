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
