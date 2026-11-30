// Sistema de temas de AURUM: Oscuro (predeterminado), Blanco, Rosado y Rojo.
// El tema se guarda en localStorage ("aurum-theme"); un script en index.html lo aplica
// antes de pintar para evitar parpadeos. No toca los datos financieros.
export type ThemeId = 'dark' | 'white' | 'pink' | 'red'

export const THEMES: { id: ThemeId; label: string; bg: string; ac: string; meta: string }[] = [
  { id: 'dark', label: 'Oscuro', bg: '#0b1713', ac: '#34e8a0', meta: '#050b09' },
  { id: 'white', label: 'Blanco', bg: '#ffffff', ac: '#0b7a55', meta: '#f5f7f9' },
  { id: 'pink', label: 'Rosado', bg: '#fdeef3', ac: '#be3f6f', meta: '#fcf1f4' },
  { id: 'red', label: 'Rojo', bg: '#281419', ac: '#ef6b73', meta: '#12090b' },
]
const KEY = 'aurum-theme'
const valid = (v: any): v is ThemeId => THEMES.some((t) => t.id === v)

export function getTheme(): ThemeId {
  const v = document.documentElement.dataset.theme
  return valid(v) ? v : 'dark'
}
export const isLight = () => getTheme() === 'white' || getTheme() === 'pink'

function paint(id: ThemeId) {
  const root = document.documentElement
  if (id === 'dark') delete root.dataset.theme
  else root.dataset.theme = id
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES.find((t) => t.id === id)!.meta)
  document.querySelectorAll<HTMLElement>('[data-theme-set]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeSet === id)))
  window.dispatchEvent(new Event('aurum:theme')) // main.ts repinta gráficos que usan colores en JS
}

export function setTheme(id: ThemeId) {
  if (!valid(id) || id === getTheme()) return
  try { localStorage.setItem(KEY, id) } catch (e) {}
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const vt = (document as any).startViewTransition
  if (vt && !calm) vt.call(document, () => paint(id))
  else paint(id)
}

/** Selector: 'c' = círculos compactos, 'f' = tarjetas con nombre. */
export function themePickerHTML(kind: 'c' | 'f' = 'c') {
  const cur = getTheme()
  return `<div class="thm thm-${kind}" role="radiogroup" aria-label="Tema de color">${THEMES.map(
    (t) => `<button type="button" role="radio" aria-checked="${t.id === cur}" data-theme-set="${t.id}" title="Tema ${t.label}"><i style="--sw1:${t.bg};--sw2:${t.ac}"></i><span>${t.label}</span></button>`,
  ).join('')}</div>`
}

function mount() {
  document.querySelectorAll<HTMLElement>('[data-theme-mount]').forEach((el) => (el.innerHTML = themePickerHTML('c')))
}

document.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('[data-theme-set]')
  if (b) setTheme(b.dataset.themeSet as ThemeId)
})
// Si se cambia el tema en otra pestaña, esta también lo sigue.
window.addEventListener('storage', (e) => {
  if (e.key === KEY && valid(e.newValue)) paint(e.newValue)
})
mount()
