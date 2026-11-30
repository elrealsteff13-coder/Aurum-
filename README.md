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
