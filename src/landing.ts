// Portada de presentación de AURUM.
// Es solo una capa visual: no lee ni escribe datos, no toca IndexedDB ni localStorage.
// "#app" en la URL = mostrando la aplicación; cualquier otra cosa = mostrando la portada.
const root = document.documentElement
let inApp = location.hash === '#app'

function apply() {
  const next = location.hash === '#app'
  root.classList.toggle('in-app', next)
  root.classList.toggle('in-landing', !next)
  if (next !== inApp) {
    inApp = next
    window.scrollTo(0, 0)
    if (next) window.dispatchEvent(new Event('aurum:enter'))
  }
}

function enter() {
  const landing = document.getElementById('landing')
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!landing || calm) { location.hash = 'app'; return }
  landing.classList.add('lp-leaving')
  setTimeout(() => { location.hash = 'app'; landing.classList.remove('lp-leaving') }, 380)
}

function home() {
  history.pushState(null, '', location.pathname + location.search)
  apply()
}

window.addEventListener('hashchange', apply)
document.addEventListener('click', (e) => {
  const t = e.target as Element
  if (t.closest('[data-lp-enter]')) { e.preventDefault(); enter() }
  else if (t.closest('#homeBtn')) home()
})
