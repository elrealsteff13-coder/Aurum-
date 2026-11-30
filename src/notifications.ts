// Alertas y notificaciones de AURUM.
// Todo se calcula con los datos reales guardados (movimientos, presupuestos, metas y pagos
// registrados por el usuario). Las notificaciones viven en S.alerts y los pagos en S.bills,
// por lo que se guardan junto al resto de los datos (IndexedDB + respaldo local).
// Cada alerta tiene una clave única en S.alerts.seen: así no se repite al recargar.
export type NType = 'bw' | 'bo' | 'pay' | 'sv' | 'info'
const TYPES: NType[] = ['bw', 'bo', 'pay', 'sv', 'info']
export const REMIND_DAYS = 3 // avisar de un pago cuando faltan 3 días o menos
const MAX_ITEMS = 60
const WARN_AT = 80 // % del presupuesto

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const ymOf = (d: Date) => iso(d).slice(0, 7)
const startDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
export function parseD(s: any): Date | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(s || ''))
  if (!m) return null
  const d = new Date(+m[1], +m[2] - 1, +m[3])
  return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null
}
export const daysTo = (due: string, now = new Date()) => {
  const d = parseD(due)
  return d ? Math.round((d.getTime() - startDay(now).getTime()) / 864e5) : null
}
export const fmtDate = (s: string) => {
  const d = parseD(s)
  return d ? d.toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : s
}
/** Siguiente vencimiento de un pago recurrente (respeta el día original aunque el mes sea más corto). */
export function nextDue(b: any): string | null {
  const d = parseD(b.due)
  if (!d || (b.rec !== 'monthly' && b.rec !== 'yearly')) return null
  const a = b.anchor || d.getDate()
  const y = d.getFullYear() + (b.rec === 'yearly' ? 1 : 0)
  const m = d.getMonth() + (b.rec === 'monthly' ? 1 : 0)
  const last = new Date(y, m + 1, 0).getDate()
  return iso(new Date(y, m, Math.min(a, last)))
}

/** Normaliza S.alerts y S.bills (datos viejos, importados o mal formados). */
export function ensure(S: any) {
  if (!S.alerts || typeof S.alerts !== 'object') S.alerts = { items: [], seen: {} }
  const A = S.alerts
  A.items = (Array.isArray(A.items) ? A.items : []).filter((n: any) => n && typeof n.id === 'string' && typeof n.key === 'string' && TYPES.includes(n.type))
    .map((n: any) => ({ id: n.id, key: n.key, type: n.type, title: String(n.title || ''), msg: String(n.msg || ''), ts: +n.ts || 0, read: !!n.read }))
  if (!A.seen || typeof A.seen !== 'object' || Array.isArray(A.seen)) A.seen = {}
  S.bills = (Array.isArray(S.bills) ? S.bills : []).filter((b: any) => b && b.id && parseD(b.due) && String(b.name || '').trim())
    .map((b: any) => ({ id: String(b.id), name: String(b.name).trim().slice(0, 40), amount: +b.amount > 0 ? +b.amount : 0, due: b.due, rec: ['once', 'monthly', 'yearly'].includes(b.rec) ? b.rec : 'once', anchor: +b.anchor || parseD(b.due)!.getDate() }))
}

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

/** Agrega una notificación si su clave no se había usado. Devuelve true si cambió algo. */
export function addNote(S: any, key: string, type: NType, title: string, msg: string, silent = false, ts = Date.now()) {
  const A = S.alerts
  if (A.seen[key]) return false
  A.seen[key] = ts
  if (!silent) {
    A.items.unshift({ id: uid(), key, type, title, msg, ts, read: false })
    while (A.items.length > MAX_ITEMS) {
      const i = A.items.map((n: any) => n.read).lastIndexOf(true)
      A.items.splice(i >= 0 ? i : A.items.length - 1, 1)
    }
  }
  return true
}
const drop = (A: any, key: string) => (key in A.seen ? (delete A.seen[key], true) : false)

/** Revisa los datos reales y crea las alertas que falten. Devuelve true si hubo cambios. */
export function genAlerts(S: any, fmt: (n: number) => string, now = new Date()): boolean {
  const before = JSON.stringify(S.alerts) + JSON.stringify(S.bills)
  ensure(S)
  const A = S.alerts
  const baseline = !A.v // primera revisión de datos anteriores: no avisar de logros antiguos
  const cur = ymOf(now), prev = ymOf(new Date(now.getFullYear(), now.getMonth() - 1, 1))
  const ts = now.getTime()
  const inM = (k: string) => S.movs.filter((m: any) => String(m.date).slice(0, 7) === k)
  const tot = (a: any[], t: string) => Math.round(a.filter((m) => m.type === t).reduce((s, m) => s + m.amount, 0) * 100) / 100
  const mc = inM(cur), mp = inM(prev)

  // --- Presupuestos del mes actual ---
  Object.entries(S.budgets || {}).forEach(([cat, b]: [string, any]) => {
    if (!(b > 0)) return
    const s = tot(mc.filter((m: any) => m.cat === cat), 'gasto')
    const p = (s / b) * 100, c = cat.toLowerCase()
    if (s > b) addNote(S, `b:${cur}:${cat}:o:${b}`, 'bo', 'Presupuesto excedido', `Tu presupuesto de ${c} ha sido superado por ${fmt(s - b)}.`, false, ts)
    else if (p >= WARN_AT) addNote(S, `b:${cur}:${cat}:w:${b}`, 'bw', 'Presupuesto casi agotado', `Has utilizado el ${Math.floor(p)}% de tu presupuesto de ${c}. Te quedan ${fmt(b - s)}.`, false, ts)
  })

  // --- Ahorro: solo si ambos meses tienen ingresos y gastos registrados ---
  const ok = (a: any[]) => a.some((m) => m.type === 'ingreso') && a.some((m) => m.type === 'gasto')
  if (ok(mc) && ok(mp)) {
    const sv = tot(mc, 'ingreso') - tot(mc, 'gasto'), ps = tot(mp, 'ingreso') - tot(mp, 'gasto')
    if (sv > 0 && sv > ps) addNote(S, `s:${cur}`, 'sv', '¡Has ahorrado más que el mes pasado!', `Este mes llevas ${fmt(sv)} ahorrados; el mes anterior fueron ${fmt(ps)}.`, false, ts)
  }

  // --- Metas de ahorro (se vuelven a avisar si el usuario retira dinero y la alcanza de nuevo) ---
  S.goals.forEach((g: any) => {
    if (!(g.target > 0)) return
    const p = (g.saved / g.target) * 100, kd = `g:${g.id}:done`, kn = `g:${g.id}:near`
    if (g.saved >= g.target) addNote(S, kd, 'sv', '¡Meta alcanzada!', `Completaste tu meta “${g.name}” (${fmt(g.target)}). ¡Felicitaciones!`, baseline, ts)
    else {
      drop(A, kd)
      if (p >= 90) addNote(S, kn, 'sv', 'Estás cerca de tu meta', `¡Estás a un ${Math.ceil(100 - p)}% de alcanzar tu meta “${g.name}”! Te faltan ${fmt(g.target - g.saved)}.`, false, ts)
      else drop(A, kn)
    }
  })

  // --- Pagos próximos registrados por el usuario ---
  S.bills.forEach((b: any) => {
    const d = daysTo(b.due, now)
    if (d === null) return
    const k = `p:${b.id}:${b.due}`
    if (d < 0) addNote(S, k + ':late', 'pay', 'Pago vencido', `Tu pago de ${b.name.toLowerCase()} venció el ${fmtDate(b.due)}.`, false, ts)
    else if (d === 0) addNote(S, k + ':today', 'pay', 'Pago para hoy', `Tu pago de ${b.name.toLowerCase()} vence hoy.`, false, ts)
    else if (d <= REMIND_DAYS) addNote(S, k + ':soon', 'pay', 'Pago próximo', `Tu pago de ${b.name.toLowerCase()} se acerca: vence el ${fmtDate(b.due)}.`, false, ts)
  })

  // Limpieza: claves de hace más de 14 meses ya no hacen falta
  const old = ts - 425 * 864e5
  Object.keys(A.seen).forEach((k) => { if (A.seen[k] < old) delete A.seen[k] })
  A.v = 1
  return before !== JSON.stringify(S.alerts) + JSON.stringify(S.bills)
}

// ---------- Interfaz ----------
const ICON: Record<NType | 'bell', string> = {
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4"/>',
  bw: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.2v.1"/>',
  bo: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.4v.1"/>',
  pay: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3.5v3M15 3.5v3"/>',
  sv: '<path d="M7 4h10v4a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 13v4M8 20h8M10 17h4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.1"/>',
}
const svg = (k: NType | 'bell') => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`
const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export const unread = (S: any) => (S?.alerts?.items || []).filter((n: any) => !n.read).length

function ago(ts: number) {
  const m = Math.round((Date.now() - ts) / 6e4)
  if (m < 1) return 'ahora'
  if (m < 60) return `hace ${m} min`
  const h = Math.round(m / 60)
  if (h < 24) return `hace ${h} h`
  const d = Math.round(h / 24)
  return d === 1 ? 'ayer' : d < 7 ? `hace ${d} días` : new Date(ts).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' })
}

/** Contenido de <div id="nw">: campana con contador y, si está abierto, el panel. */
export function bellHTML(S: any, open: boolean, ring: boolean) {
  const items = S?.alerts?.items || [], n = unread(S)
  const label = n ? `Notificaciones: ${n} sin leer` : 'Notificaciones'
  const list = items.length
    ? items.map((i: any) => `<li class="ni ${i.read ? '' : 'un'} nt-${i.type}"><button type="button" class="ni-b" data-nr="${i.id}"><span class="ni-ic">${svg(i.type)}</span><span class="ni-tx"><b>${esc(i.title)}</b><span>${esc(i.msg)}</span><small>${ago(i.ts)}${i.read ? '' : ' · sin leer'}</small></span>${i.read ? '' : '<i class="ni-dot" aria-hidden="true"></i>'}</button><button type="button" class="ni-x" data-nd="${i.id}" aria-label="Eliminar notificación" title="Eliminar">×</button></li>`).join('')
    : '<li class="ni-empty">Todo en orden por ahora.<br>Te avisaremos cuando un presupuesto llegue al 80%, una meta esté cerca o un pago esté por vencer.</li>'
  return `<button type="button" class="bell${ring && n ? ' ring' : ''}" id="bell" aria-haspopup="true" aria-expanded="${open}" aria-label="${label}" title="${label}">${svg('bell')}${n ? `<span class="bdg">${n > 9 ? '9+' : n}</span>` : ''}</button>${open ? `<div class="np" role="region" aria-label="Panel de notificaciones"><div class="np-h"><div><b>Notificaciones</b><small>${n ? `${n} sin leer` : 'Todo leído'}</small></div><div class="np-a"><button type="button" class="gh" id="nra" ${n ? '' : 'disabled'}>Marcar todas como leídas</button>${items.some((i: any) => i.read) ? '<button type="button" class="gh" id="ncl">Borrar leídas</button>' : ''}</div></div><ul class="np-l">${list}</ul></div>` : ''}`
}

/** Tarjeta "Pagos próximos" (vista Presupuestos). */
export function billsHTML(S: any, fmt: (n: number) => string) {
  const L = [...S.bills].sort((a: any, b: any) => a.due.localeCompare(b.due))
  const REC: any = { once: 'Una vez', monthly: 'Cada mes', yearly: 'Cada año' }
  const row = (b: any) => {
    const d = daysTo(b.due)!
    const st = d < 0 ? ['dn', d === -1 ? 'Venció ayer' : `Venció hace ${-d} días`] : d === 0 ? ['dn', 'Vence hoy'] : d <= REMIND_DAYS ? ['wa', d === 1 ? 'Mañana' : `En ${d} días`] : ['mu', `En ${d} días`]
    return `<div class="bill"><div class="bill-i"><b>${esc(b.name)}</b>${b.amount ? ` <span class="sub">· ${fmt(b.amount)}</span>` : ''}<div class="sub">${fmtDate(b.due)} · ${REC[b.rec]}</div></div><span class="chip ${st[0]}">${st[1]}</span><div class="bill-a"><button class="btn" data-bp="${b.id}" title="Marcar como pagado">Pagado</button><button class="gh" data-be="${b.id}" title="Editar" aria-label="Editar pago">✎</button><button class="gh" data-bx="${b.id}" title="Eliminar" aria-label="Eliminar pago">🗑</button></div></div>`
  }
  return `<div class="card" style="margin-top:14px"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Pagos próximos</h2><button class="btn" id="newBill" style="flex:0;white-space:nowrap">＋ Nuevo pago</button></div><p class="sub">Registra internet, agua, luz, alquiler o suscripciones. Aurum te avisa ${REMIND_DAYS} días antes del vencimiento, usando solo las fechas que tú indiques.</p>${L.length ? L.map(row).join('') : '<div class="empty">Aún no registraste pagos.<br>Pulsa “Nuevo pago” para agregar el primero.</div>'}</div>`
}
