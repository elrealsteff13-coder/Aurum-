// Calendario financiero de AURUM.
// Solo dibuja: lee los movimientos (S.movs) y los pagos próximos (S.bills) que ya guarda la app.
// No crea almacenamiento propio, así que todo se mantiene al recargar y se sincroniza solo.
import { parseD, daysTo, fmtDate, REMIND_DAYS } from './notifications'

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const WEEK = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const pad = (n: number) => String(n).padStart(2, '0')
const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
const r2 = (n: number) => Math.round(n * 100) / 100

export interface CalCtx { S: any; ym: string; sel: string; fmt: (n: number) => string; icons: Record<string, string>; today: string }

/** Vencimientos del mes: el pago real (b.due) y, si se repite, sus próximas apariciones. */
function billsInMonth(S: any, ym: string): Record<string, any[]> {
  const out: Record<string, any[]> = {}
  const [y, m] = ym.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  ;(S.bills || []).forEach((b: any) => {
    const d = parseD(b.due)
    if (!d) return
    const dueYm = b.due.slice(0, 7)
    let day = 0
    if (dueYm === ym) day = d.getDate()
    else if (ym > dueYm && b.rec === 'monthly') day = Math.min(b.anchor || d.getDate(), last)
    else if (ym > dueYm && b.rec === 'yearly' && m === d.getMonth() + 1) day = Math.min(b.anchor || d.getDate(), last)
    if (!day) return
    const date = `${ym}-${pad(day)}`
    ;(out[date] = out[date] || []).push({ b, date, real: b.due === date })
  })
  return out
}

const state = (date: string) => {
  const d = daysTo(date)!
  return d < 0 ? 'late' : d <= REMIND_DAYS ? 'soon' : 'ok'
}
const stText = (date: string) => {
  const d = daysTo(date)!
  return d < 0 ? (d === -1 ? 'Venció ayer' : `Venció hace ${-d} días`) : d === 0 ? 'Vence hoy' : d === 1 ? 'Vence mañana' : `En ${d} días`
}

export const monthLabel = (ym: string) => `${MONTHS[+ym.slice(5) - 1]} ${ym.slice(0, 4)}`

export function calendarHTML(c: CalCtx, dir = 0): string {
  const { S, ym, sel, fmt } = c
  const movs = S.movs.filter((m: any) => String(m.date).slice(0, 7) === ym)
  const bills = billsInMonth(S, ym)
  const byDate: Record<string, any[]> = {}
  movs.forEach((m: any) => (byDate[m.date] = byDate[m.date] || []).push(m))

  // ---- resumen del mes ----
  const inc = r2(movs.filter((m: any) => m.type === 'ingreso').reduce((s: number, m: any) => s + m.amount, 0))
  const exp = r2(movs.filter((m: any) => m.type === 'gasto').reduce((s: number, m: any) => s + m.amount, 0))
  const bal = r2(inc - exp)
  const nBills = Object.values(bills).reduce((s, a) => s + a.length, 0)
  const kpi = (l: string, v: string, cls = '', extra = '') => `<div class="cal-kpi"><small>${l}</small><b class="${cls}">${v}</b>${extra}</div>`
  const summary = `<div class="cal-sum">${kpi('Ingresos del mes', fmt(inc), 'up')}${kpi('Gastos del mes', fmt(exp), 'dn')}${kpi('Balance mensual', (bal > 0 ? '+' : '') + fmt(bal), bal < 0 ? 'dn' : 'up')}${kpi('Movimientos', String(movs.length), '', nBills ? `<small class="wa">+ ${nBills} pago${nBills > 1 ? 's' : ''} pendiente${nBills > 1 ? 's' : ''}</small>` : '')}</div>`

  // ---- cuadrícula ----
  const [y, m] = ym.split('-').map(Number)
  const days = new Date(y, m, 0).getDate()
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7 // semana empieza el lunes
  let cells = '<span class="cal-bl" aria-hidden="true"></span>'.repeat(lead)
  for (let d = 1; d <= days; d++) {
    const date = `${ym}-${pad(d)}`
    const ms = byDate[date] || [], bs = bills[date] || []
    const hasI = ms.some((x) => x.type === 'ingreso'), hasE = ms.some((x) => x.type === 'gasto')
    const st = bs.length ? bs.map((x) => state(x.date)).sort().includes('late') ? 'late' : bs.some((x) => state(x.date) === 'soon') ? 'soon' : 'ok' : ''
    const dots = `${hasI ? '<i class="dt i"></i>' : ''}${hasE ? '<i class="dt e"></i>' : ''}${bs.length ? '<i class="dt p"></i>' : ''}`
    const label = `${d} de ${MONTHS[m - 1].toLowerCase()}` + (ms.length ? `, ${ms.length} movimiento${ms.length > 1 ? 's' : ''}` : '') + (bs.length ? `, ${bs.length} pago${bs.length > 1 ? 's' : ''} pendiente${bs.length > 1 ? 's' : ''}` : '')
    cells += `<button type="button" class="cal-d${date === sel ? ' sel' : ''}${date === c.today ? ' now' : ''}${st && st !== 'ok' ? ' ' + st : ''}" data-cd="${date}" aria-pressed="${date === sel}" aria-label="${label}"><span class="n">${d}</span><span class="dots">${dots}</span></button>`
  }
  const grid = `<div class="cal-card"><div class="cal-nav"><button type="button" class="gh" data-cm="-1" aria-label="Mes anterior">‹</button><div class="cal-mt"><b>${monthLabel(ym)}</b><button type="button" class="cal-today" data-cm="0">Hoy</button></div><button type="button" class="gh" data-cm="1" aria-label="Mes siguiente">›</button></div>
    <div class="cal-wk" aria-hidden="true">${WEEK.map((w) => `<span>${w}</span>`).join('')}</div>
    <div class="cal-grid${dir > 0 ? ' sl-r' : dir < 0 ? ' sl-l' : ''}">${cells}</div>
    <div class="cal-leg"><span><i class="dt i"></i>Ingreso</span><span><i class="dt e"></i>Gasto</span><span><i class="dt p"></i>Pago pendiente</span><span><i class="ring"></i>Vence pronto / vencido</span></div></div>`

  // ---- panel del día seleccionado ----
  const dm = (byDate[sel] || []).slice().sort((a, b) => (a.ts || 0) - (b.ts || 0))
  const db = bills[sel] || []
  const di = r2(dm.filter((x) => x.type === 'ingreso').reduce((s, x) => s + x.amount, 0))
  const de = r2(dm.filter((x) => x.type === 'gasto').reduce((s, x) => s + x.amount, 0))
  const title = fmtDate(sel)
  const movHTML = dm.map((x, i) => `<li class="cal-mv" style="animation-delay:${i * 40}ms"><span class="cal-ic ${x.type === 'ingreso' ? 'i' : 'e'}">${c.icons[x.cat] || '🧾'}</span><div class="cal-mi"><b>${esc(x.desc)}</b><span class="sub">${esc(x.cat)} · <span class="cal-tp ${x.type === 'ingreso' ? 'up' : 'dn'}">${x.type === 'ingreso' ? 'Ingreso' : 'Gasto'}</span></span></div><span class="cal-am ${x.type === 'ingreso' ? 'up' : 'dn'}">${x.type === 'ingreso' ? '+' : '−'}${fmt(x.amount)}</span><span class="cal-ac"><button class="gh" data-ed="${x.id}" title="Editar" aria-label="Editar movimiento">✎</button><button class="gh" data-del="${x.id}" title="Eliminar" aria-label="Eliminar movimiento">🗑</button></span></li>`).join('')
  const billHTML = db.map(({ b, date, real }) => {
    const s = state(date)
    return `<li class="cal-mv cal-bill ${s}"><span class="cal-ic p">📅</span><div class="cal-mi"><b>${esc(b.name)}</b><span class="sub">Pago pendiente${b.rec === 'monthly' ? ' · cada mes' : b.rec === 'yearly' ? ' · cada año' : ''} · <span class="${s === 'late' ? 'dn' : s === 'soon' ? 'wa' : ''}">${stText(date)}</span></span></div><span class="cal-am wa">${b.amount ? fmt(b.amount) : '—'}</span><span class="cal-ac">${real ? `<button class="btn" data-bp="${b.id}" title="Marcar como pagado">Pagado</button>` : ''}</span></li>`
  }).join('')
  const panel = `<div class="cal-card cal-panel"><div class="cal-ph"><div><small class="sub">Día seleccionado</small><h2>${esc(title)}</h2></div><button type="button" class="btn" data-cnew="1">＋ Registrar</button></div>
    <div class="cal-ds"><div><small>Ingresos</small><b class="up">${fmt(di)}</b></div><div><small>Gastos</small><b class="dn">${fmt(de)}</b></div><div><small>Neto</small><b class="${di - de < 0 ? 'dn' : 'up'}">${fmt(r2(di - de))}</b></div></div>
    ${dm.length || db.length ? `<ul class="cal-list">${billHTML}${movHTML}</ul>` : '<div class="empty">Sin movimientos ni pagos este día.<br>Usa “Registrar” para agregar un ingreso o gasto con esta fecha.</div>'}</div>`

  return `${summary}<div class="cal-layout">${grid}${panel}</div>`
}
