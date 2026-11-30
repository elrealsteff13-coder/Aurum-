// Asistente Aurum: interfaz del chat.
// Todo es local. No hay peticiones de red. Solo lee los datos de la app si el usuario activa el interruptor.
import './assistant.css'
import { reply, INITIAL_CHIPS, type AurumState } from './assistant-engine'

const KEY = 'aurum.assistant.useData' // preferencia del interruptor (localStorage)
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

const ICON_CHAT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.2 3.6a.6.6 0 0 1-1-.46V16h-.3A2.5 2.5 0 0 1 4 13.5z"/><path class="sp" d="M12 6.2l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z"/></svg>'
const ICON_SEND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l16-8-6 16-2.6-6.4z"/></svg>'

type Msg = { who: 'bot' | 'me'; text: string }

function fmtMsg(t: string): string {
  const esc = t.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
  return esc.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>')
}

function readPref(): boolean { try { return localStorage.getItem(KEY) === '1' } catch { return false } }
function writePref(v: boolean) { try { localStorage.setItem(KEY, v ? '1' : '0') } catch { /* sin almacenamiento: se ignora */ } }

// Los datos viven en main.ts; solo se leen (nunca se modifican) y solo con el interruptor activado.
function liveState(): AurumState | null {
  const a = (window as any).__aurum
  const S = a && a.state
  return S && Array.isArray(S.movs) ? (S as AurumState) : null
}

function init() {
  const root = document.createElement('div')
  root.className = 'asst-root'
  root.innerHTML = `
    <button type="button" class="asst-fab" id="asst-fab" aria-label="Abrir Asistente Aurum" aria-expanded="false" aria-controls="asst-panel">${ICON_CHAT}<span class="asst-fab-tip">Ayuda</span></button>
    <section class="asst-panel" id="asst-panel" role="dialog" aria-label="Asistente Aurum">
      <header class="asst-head">
        <div class="asst-av" aria-hidden="true">${ICON_CHAT}</div>
        <div class="asst-ttl"><b>Asistente Aurum</b><small><i class="asst-live"></i>Local · sin conexión necesaria</small></div>
        <button type="button" class="asst-ib" data-asst="min" aria-label="Minimizar" title="Minimizar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12"/></svg></button>
        <button type="button" class="asst-ib" data-asst="close" aria-label="Cerrar" title="Cerrar y borrar la conversación"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </header>
      <div class="asst-data">
        <div><b>Usar mis datos financieros</b><small id="asst-data-sub"></small></div>
        <button type="button" class="asst-sw" id="asst-sw" role="switch" aria-checked="false" aria-label="Usar mis datos financieros"><i></i></button>
      </div>
      <div class="asst-log" id="asst-log" role="log" aria-live="polite"></div>
      <div class="asst-in">
        <input id="asst-input" type="text" placeholder="Escribe tu pregunta…" maxlength="300" autocomplete="off" autocapitalize="sentences" enterkeyhint="send" aria-label="Escribe tu pregunta">
        <button type="button" class="asst-send" id="asst-send" aria-label="Enviar">${ICON_SEND}</button>
      </div>
    </section>`
  document.body.appendChild(root)

  const $ = <T extends HTMLElement>(s: string) => root.querySelector(s) as T
  const fab = $<HTMLButtonElement>('#asst-fab'), panel = $<HTMLElement>('#asst-panel'), log = $<HTMLElement>('#asst-log')
  const input = $<HTMLInputElement>('#asst-input'), sw = $<HTMLButtonElement>('#asst-sw'), sub = $<HTMLElement>('#asst-data-sub')

  let msgs: Msg[] = [], chips: string[] = [], typing = false, useData = readPref(), pending = '', needAction = false, busy: number | undefined
  let open = false

  const scroll = () => { log.scrollTop = log.scrollHeight }

  function paintSwitch() {
    sw.setAttribute('aria-checked', String(useData))
    sw.classList.toggle('on', useData)
    sub.textContent = useData ? 'Activado: respondo con tus datos, procesados en tu dispositivo' : 'Desactivado: solo explico cómo usar Aurum'
  }

  function paint() {
    log.innerHTML = ''
    msgs.forEach(m => {
      const d = document.createElement('div')
      d.className = 'asst-m ' + m.who
      d.innerHTML = fmtMsg(m.text)
      log.appendChild(d)
    })
    if (typing) {
      const d = document.createElement('div')
      d.className = 'asst-m bot asst-typing'
      d.setAttribute('aria-label', 'El asistente está escribiendo')
      d.innerHTML = '<i></i><i></i><i></i>'
      log.appendChild(d)
    } else if (chips.length || needAction) {
      const w = document.createElement('div')
      w.className = 'asst-chips'
      if (needAction) {
        const b = document.createElement('button')
        b.type = 'button'; b.className = 'asst-chip pri'; b.setAttribute('data-asst', 'enable'); b.textContent = 'Activar el uso de mis datos'
        w.appendChild(b)
      }
      chips.forEach(c => {
        const b = document.createElement('button')
        b.type = 'button'; b.className = 'asst-chip'; b.setAttribute('data-asst-q', c); b.textContent = c
        w.appendChild(b)
      })
      log.appendChild(w)
    }
    scroll()
  }

  function welcome() {
    msgs = [{ who: 'bot', text: '¡Hola! Soy el **Asistente Aurum** ◈\nTe ayudo a usar la app: movimientos, presupuestos, metas y más. Si activas **“Usar mis datos financieros”**, también puedo responder con tus números.\n\nPrueba con una de estas preguntas:' }]
    chips = INITIAL_CHIPS.slice(); typing = false; needAction = false; pending = ''
    paint()
  }

  function ask(q: string) {
    q = q.trim()
    if (!q || typing) return
    msgs.push({ who: 'me', text: q }); chips = []; needAction = false; typing = true; paint()
    const r = reply(q, useData ? liveState() : null)
    const wait = calm() ? 0 : Math.min(450 + r.text.length * 3, 1100)
    busy = window.setTimeout(() => {
      msgs.push({ who: 'bot', text: r.text }); chips = r.chips; needAction = !!r.needsData; pending = r.needsData ? q : ''; typing = false; paint()
    }, wait)
  }

  function setOpen(v: boolean) {
    open = v
    root.classList.toggle('open', v)
    fab.setAttribute('aria-expanded', String(v))
    fab.setAttribute('aria-label', v ? 'Minimizar Asistente Aurum' : 'Abrir Asistente Aurum')
    if (v) { scroll(); setTimeout(() => { if (matchMedia('(min-width:761px)').matches) input.focus() }, 60) }
  }

  function reset() { if (busy) clearTimeout(busy); welcome() }

  root.addEventListener('click', e => {
    const t = (e.target as Element).closest('button')
    if (!t) return
    const a = t.getAttribute('data-asst'), q = t.getAttribute('data-asst-q')
    if (t.id === 'asst-fab') setOpen(!open)
    else if (a === 'min') { setOpen(false); fab.focus() }
    else if (a === 'close') { setOpen(false); reset(); fab.focus() }
    else if (a === 'enable') { useData = true; writePref(true); paintSwitch(); const p = pending; needAction = false; pending = ''; if (p) ask(p); else paint() }
    else if (q) ask(q)
    else if (t.id === 'asst-sw') {
      useData = !useData; writePref(useData); paintSwitch()
      msgs.push({ who: 'bot', text: useData ? 'Listo: ahora puedo usar tus datos de Aurum para responder (se procesan solo en tu dispositivo). Prueba con “¿Cuánto gasté este mes?” o “¿Cómo van mis presupuestos?”.' : 'Entendido: dejé de usar tus datos. A partir de ahora solo te explico cómo funciona Aurum.' })
      chips = useData ? ['¿Cuánto gasté este mes?', '¿Cuál es mi balance?', '¿Cómo van mis presupuestos?', '¿Cómo van mis metas?'] : INITIAL_CHIPS.slice()
      needAction = false; pending = ''; paint()
    } else if (t.id === 'asst-send') { const v = input.value; input.value = ''; ask(v); if (matchMedia('(min-width:761px)').matches) input.focus() }
  })
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const v = input.value; input.value = ''; ask(v) }
  })
  root.addEventListener('keydown', e => { if (e.key === 'Escape' && open) { setOpen(false); fab.focus() } })

  paintSwitch()
  welcome()
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init)
else init()
