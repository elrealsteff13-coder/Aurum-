// Motor del Asistente Aurum.
// 100% local: sin red, sin APIs, sin claves. Solo reconocimiento de palabras clave/intenciones
// y respuestas programadas. Si `state` es null NUNCA toca datos financieros (modo "solo ayuda").

export type Mov = { id?: string; type: 'ingreso' | 'gasto'; amount: number; desc?: string; cat: string; date: string; ts?: number; pay?: string; note?: string }
export type Goal = { id?: string; name: string; icon?: string; target: number; saved: number; deadline?: string; log?: { date: string; amt: number }[] }
export type AurumState = { cur: string; initial: number; name?: string; movs: Mov[]; budgets: Record<string, number>; goals: Goal[] }
export type Reply = { text: string; chips: string[]; needsData?: boolean }

/* ------------------------------------------------------------------ constantes (iguales a las de la app) */
const CUR: Record<string, string> = { PEN: 'S/', USD: '$', EUR: '€' }
const EXP = ['Alimentación', 'Transporte', 'Estudios', 'Vivienda', 'Servicios', 'Salud', 'Entretenimiento', 'Compras', 'Suscripciones', 'Salidas', 'Mascotas', 'Deudas', 'Otros']
const INC = ['Sueldo', 'Freelance', 'Negocio', 'Ventas', 'Regalos', 'Otros ingresos']

export const INITIAL_CHIPS = [
  '¿Cómo registro un gasto?',
  '¿Cómo creo un presupuesto?',
  '¿Cómo puedo ahorrar?',
  '¿Cómo registro un ingreso?',
  '¿Cómo funcionan las metas?',
]
const FALLBACK_CHIPS = ['¿Cómo registro un gasto?', '¿Cómo creo un presupuesto?', '¿Cómo funcionan las metas?', '¿Qué muestran las estadísticas?']

/* ------------------------------------------------------------------ normalización y coincidencias */
export const norm = (s: string) =>
  String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9%$ ]+/g, ' ').replace(/\s+/g, ' ').trim()

// "stem" => token que EMPIEZA con el stem; "=palabra" => token exacto; "dos_palabras" => frase
function hit(text: string, tokens: string[], stem: string): boolean {
  if (stem[0] === '=') return tokens.includes(stem.slice(1))
  if (stem.includes('_')) return (' ' + text + ' ').includes(' ' + stem.replace(/_/g, ' ') + ' ')
  return tokens.some(t => t.startsWith(stem))
}

type KW = [string, number] // [stems separados por espacio, peso]
type Intent = {
  id: string
  kw: KW[]
  data?: boolean // necesita datos del usuario
  maxTokens?: number // solo para saludos/gracias: mensajes cortos
  howto?: string // texto "dónde verlo" cuando los datos están desactivados
  text?: string // respuesta fija
  run?: (c: Ctx) => string // respuesta calculada
  next?: string[]
}
type Ctx = { S: AurumState | null; q: string; tokens: string[]; now: Date }

/* ------------------------------------------------------------------ utilidades de datos */
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const ymOf = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
const prevYm = (k: string) => { const [y, m] = k.split('-').map(Number); return ymOf(new Date(y, m - 2, 1)) }
const label = (k: string) => { const [y, m] = k.split('-').map(Number); return MESES[m - 1] + ' de ' + y }
const r2 = (n: number) => Math.round(n * 100) / 100
const sym = (S: AurumState) => CUR[S.cur] || 'S/'
const fmt = (S: AurumState, n: number) => (n < 0 ? '-' : '') + sym(S) + ' ' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const monthMovs = (S: AurumState, k: string) => S.movs.filter(m => m.date.slice(0, 7) === k)
const sumT = (a: Mov[], t: string) => r2(a.filter(m => m.type === t).reduce((s, m) => s + m.amount, 0))
const byCat = (a: Mov[], t = 'gasto') => {
  const o: Record<string, number> = {}
  a.filter(m => m.type === t).forEach(m => (o[m.cat] = (o[m.cat] || 0) + m.amount))
  return Object.entries(o).sort((x, y) => y[1] - x[1])
}
// Misma fórmula que el "Balance total" de la app
const balance = (S: AurumState) => r2(S.initial + sumT(S.movs, 'ingreso') - sumT(S.movs, 'gasto') - S.goals.reduce((s, g) => s + g.saved, 0))
const monthlySave = (S: AurumState) => {
  const ks = [...new Set(S.movs.map(m => m.date.slice(0, 7)))]
  if (!ks.length) return 0
  return Math.max(0, (sumT(S.movs, 'ingreso') - sumT(S.movs, 'gasto')) / ks.length)
}
const monthKey = (c: Ctx) => (/(mes (pasado|anterior)|ultimo mes|mes previo)/.test(c.q) ? prevYm(ymOf(c.now)) : ymOf(c.now))
const isCurrent = (c: Ctx) => monthKey(c) === ymOf(c.now)

const CAT_WORDS: [string, string][] = [
  ['Alimentación', 'alimentacion comida comidas supermercado almuerzo mercado desayuno cena'],
  ['Transporte', 'transporte taxi bus pasaje pasajes gasolina combustible movilidad'],
  ['Estudios', 'estudios estudio universidad curso cursos colegio pension libros'],
  ['Vivienda', 'vivienda alquiler renta hipoteca casa'],
  ['Servicios', 'servicios luz agua internet telefono'],
  ['Salud', 'salud medicina medicinas doctor medico clinica farmacia'],
  ['Entretenimiento', 'entretenimiento cine juegos videojuegos diversion'],
  ['Compras', 'compras ropa zapatos'],
  ['Suscripciones', 'suscripciones suscripcion netflix spotify'],
  ['Salidas', 'salidas salida restaurante restaurantes bar fiesta'],
  ['Mascotas', 'mascotas mascota perro gato veterinario'],
  ['Deudas', 'deudas deuda prestamo prestamos cuotas'],
  ['Otros', '=otros'],
]
function catFromText(tokens: string[]): string | null {
  for (const [cat, words] of CAT_WORDS) if (words.split(' ').some(w => hit('', tokens, w.startsWith('=') ? w : w))) return cat
  return null
}

function statusOf(S: AurumState, spent: number, limit: number): string {
  const p = (spent / limit) * 100
  if (spent > limit) return `excedido por ${fmt(S, spent - limit)} ⚠`
  if (p >= 100) return 'presupuesto agotado ⚠'
  if (p >= 90) return 'alerta: casi agotado ⚠'
  if (p >= 70) return 'atención: vas al 70% o más'
  return `te quedan ${fmt(S, limit - spent)}`
}

/* ------------------------------------------------------------------ respuestas con datos */
const NO_DATA_MONTH = (S: AurumState, k: string) =>
  `Todavía no tienes movimientos en **${label(k)}**. Registra uno con el botón “＋ Agregar movimiento” y vuelve a preguntarme.`

function dSpent(c: Ctx): string {
  const S = c.S!, k = monthKey(c), cur = monthMovs(S, k), ex = sumT(cur, 'gasto')
  const cat = catFromText(c.tokens)
  if (cat) {
    const v = byCat(cur).find(x => x[0] === cat)?.[1] || 0
    let t = v ? `En **${label(k)}** gastaste **${fmt(S, v)}** en **${cat}**` + (ex ? ` (${((v / ex) * 100).toFixed(0)}% de tus gastos del mes).` : '.') : `No tienes gastos de **${cat}** en ${label(k)}.`
    const b = S.budgets[cat]
    if (b > 0) t += `\nTu presupuesto de ${cat} es ${fmt(S, b)}: ${statusOf(S, v, b)}.`
    return t
  }
  if (!cur.length || !ex) return `No tienes gastos registrados en **${label(k)}**.` + (cur.length ? '' : ' Usa “＋ Agregar movimiento” para registrar el primero.')
  const n = cur.filter(m => m.type === 'gasto').length
  let t = `En **${label(k)}** gastaste **${fmt(S, ex)}** en ${n} movimiento${n === 1 ? '' : 's'}.`
  if (isCurrent(c)) t += `\nPromedio diario: ${fmt(S, ex / c.now.getDate())}.`
  const top = byCat(cur)[0]
  if (top) t += `\nTu mayor categoría es ${top[0]} (${fmt(S, top[1])}).`
  const pe = sumT(monthMovs(S, prevYm(k)), 'gasto')
  if (pe) { const d = ex - pe; t += `\nEs ${fmt(S, Math.abs(d))} ${d > 0 ? 'más' : 'menos'} que el mes anterior (${fmt(S, pe)}).` }
  return t
}
function dIncome(c: Ctx): string {
  const S = c.S!, k = monthKey(c), cur = monthMovs(S, k), inc = sumT(cur, 'ingreso')
  if (!inc) return `No tienes ingresos registrados en **${label(k)}**.` + (cur.length ? '' : ' Usa “＋ Agregar movimiento” y elige “Ingreso”.')
  const n = cur.filter(m => m.type === 'ingreso').length
  let t = `En **${label(k)}** ingresaste **${fmt(S, inc)}** en ${n} movimiento${n === 1 ? '' : 's'}.`
  const bc = byCat(cur, 'ingreso')
  if (bc.length) t += '\nPor categoría: ' + bc.slice(0, 3).map(x => `${x[0]} ${fmt(S, x[1])}`).join(' · ') + '.'
  const pi = sumT(monthMovs(S, prevYm(k)), 'ingreso')
  if (pi) { const d = inc - pi; t += `\nEs ${fmt(S, Math.abs(d))} ${d >= 0 ? 'más' : 'menos'} que el mes anterior.` }
  return t
}
function dBalance(c: Ctx): string {
  const S = c.S!, inGoals = S.goals.reduce((s, g) => s + g.saved, 0)
  let t = `Tu **balance total** es **${fmt(S, balance(S))}**.\nSe calcula así: saldo inicial ${fmt(S, S.initial)} + ingresos ${fmt(S, sumT(S.movs, 'ingreso'))} − gastos ${fmt(S, sumT(S.movs, 'gasto'))} − dinero en metas ${fmt(S, inGoals)}.`
  const cur = monthMovs(S, ymOf(c.now))
  if (cur.length) t += `\nEste mes llevas un ahorro de ${fmt(S, sumT(cur, 'ingreso') - sumT(cur, 'gasto'))}.`
  return t
}
function dTopCat(c: Ctx): string {
  const S = c.S!, k = monthKey(c), cur = monthMovs(S, k), ex = sumT(cur, 'gasto'), bc = byCat(cur)
  if (!bc.length) return `No tienes gastos registrados en **${label(k)}**, así que aún no hay categorías para comparar.`
  return `Las categorías donde más gastaste en **${label(k)}**:\n` + bc.slice(0, 3).map((x, i) => `${i + 1}. **${x[0]}**: ${fmt(S, x[1])} (${((x[1] / ex) * 100).toFixed(0)}%)`).join('\n')
}
function dBiggest(c: Ctx): string {
  const S = c.S!, k = monthKey(c), g = monthMovs(S, k).filter(m => m.type === 'gasto').sort((a, b) => b.amount - a.amount)
  if (!g.length) return `No tienes gastos registrados en **${label(k)}**.`
  return `Tus mayores gastos de **${label(k)}**:\n` + g.slice(0, 3).map(m => `• ${m.desc || m.cat} (${m.cat}, ${m.date}): **${fmt(S, m.amount)}**`).join('\n')
}
function dBudgets(c: Ctx): string {
  const S = c.S!, k = monthKey(c), bc = byCat(monthMovs(S, k))
  const list = Object.entries(S.budgets).filter(([, v]) => v > 0)
  if (!list.length) return 'Aún no tienes presupuestos definidos. Ve a **Presupuestos**, escribe un monto mensual en la categoría que quieras controlar y yo te cuento cómo vas.'
  const rows = list.map(([cat, b]) => {
    const s = bc.find(x => x[0] === cat)?.[1] || 0
    return `• **${cat}**: ${fmt(S, s)} de ${fmt(S, b)} (${((s / b) * 100).toFixed(0)}%) — ${statusOf(S, s, b)}`
  })
  return `Así van tus presupuestos en **${label(k)}**:\n` + rows.join('\n')
}
function dGoals(c: Ctx): string {
  const S = c.S!
  if (!S.goals.length) return 'Todavía no tienes metas de ahorro. Ve a **Metas** → “＋ Nueva meta” para crear la primera.'
  const mo = monthlySave(S)
  const rows = S.goals.map(g => {
    const p = Math.min(100, (g.saved / g.target) * 100), rem = Math.max(0, g.target - g.saved)
    let l = `• ${g.icon || '🎯'} **${g.name}**: ${fmt(S, g.saved)} de ${fmt(S, g.target)} (${p.toFixed(0)}%)`
    if (rem === 0) return l + ' — ¡meta alcanzada! 🎉'
    l += ` — faltan ${fmt(S, rem)}`
    if (g.deadline) {
      const d = (new Date(g.deadline).getTime() - c.now.getTime()) / 864e5
      l += d > 0 ? `. Para llegar a tiempo: ${fmt(S, rem / (d / 30.4))}/mes` : '. La fecha límite ya pasó'
    } else if (mo > 0) {
      const est = new Date(c.now.getTime() + (rem / mo) * 30.4 * 864e5)
      l += `. Fecha estimada: ${MESES[est.getMonth()]} de ${est.getFullYear()}`
    }
    return l
  })
  return 'Progreso de tus metas:\n' + rows.join('\n')
}
function dSavings(c: Ctx): string {
  const S = c.S!, k = monthKey(c), cur = monthMovs(S, k), inc = sumT(cur, 'ingreso'), ex = sumT(cur, 'gasto')
  if (!cur.length) return NO_DATA_MONTH(S, k)
  let t = `En **${label(k)}** ahorraste **${fmt(S, inc - ex)}**`
  t += inc > 0 ? ` (el **${(((inc - ex) / inc) * 100).toFixed(1)}%** de tus ingresos).` : '. Como no hay ingresos registrados ese mes, no puedo calcular el porcentaje.'
  const inGoals = S.goals.reduce((s, g) => s + g.saved, 0)
  if (inGoals) t += `\nTienes ${fmt(S, inGoals)} guardados en tus metas.`
  return t
}
function dRecent(c: Ctx): string {
  const S = c.S!
  const r = [...S.movs].sort((a, b) => b.date.localeCompare(a.date) || (b.ts || 0) - (a.ts || 0)).slice(0, 5)
  if (!r.length) return 'Aún no tienes movimientos registrados.'
  return 'Tus últimos movimientos:\n' + r.map(m => `• ${m.date} · ${m.desc || m.cat} (${m.cat}): ${m.type === 'ingreso' ? '+' : '−'}${fmt(S, m.amount)}`).join('\n')
}
function dCompare(c: Ctx): string {
  const S = c.S!, k = ymOf(c.now), p = prevYm(k), cu = monthMovs(S, k), pv = monthMovs(S, p)
  if (!pv.length) return `No tienes movimientos en ${label(p)}, así que no hay con qué comparar.`
  const line = (name: string, a: number, b: number) => b ? `• ${name}: ${fmt(S, a)} vs ${fmt(S, b)} (${a >= b ? '▲' : '▼'} ${Math.abs(((a - b) / b) * 100).toFixed(0)}%)` : `• ${name}: ${fmt(S, a)} vs ${fmt(S, b)}`
  return `${label(k)} frente a ${label(p)}:\n` + line('Gastos', sumT(cu, 'gasto'), sumT(pv, 'gasto')) + '\n' + line('Ingresos', sumT(cu, 'ingreso'), sumT(pv, 'ingreso'))
}
function dSummary(c: Ctx): string {
  const S = c.S!, k = monthKey(c), cur = monthMovs(S, k), inc = sumT(cur, 'ingreso'), ex = sumT(cur, 'gasto')
  let t = `Resumen de **${label(k)}**:\n• Balance total: ${fmt(S, balance(S))}\n• Ingresos: ${fmt(S, inc)}\n• Gastos: ${fmt(S, ex)}\n• Ahorro del mes: ${fmt(S, inc - ex)}` + (inc ? ` (${(((inc - ex) / inc) * 100).toFixed(1)}%)` : '')
  const top = byCat(cur)[0]
  if (top) t += `\n• Mayor gasto: ${top[0]} (${fmt(S, top[1])})`
  const bc = byCat(cur)
  const risk = Object.entries(S.budgets).filter(([cat, b]) => b > 0 && (bc.find(x => x[0] === cat)?.[1] || 0) / b >= 0.7)
  if (risk.length) t += '\n• Presupuestos en riesgo: ' + risk.map(([cat]) => cat).join(', ')
  if (S.goals.length) t += `\n• Metas activas: ${S.goals.length}`
  if (!cur.length) t += '\n\nAún no registraste movimientos este mes.'
  return t
}
function tips(c: Ctx): string {
  let t = 'Algunas ideas para ahorrar, usando lo que ya tiene Aurum:\n• **Registra todo**: lo que no se mide no se controla. Anota cada gasto, incluso los pequeños.\n• **Pon límites** en **Presupuestos** a las categorías donde más gastas; Aurum te avisa al 70%, 90% y 100%.\n• **Crea una meta** en **Metas** y aporta apenas cobres, antes de gastar.\n• **Revisa Estadísticas**: ahí ves qué categorías subieron frente al mes pasado y los posibles gastos recurrentes.\n• **Vigila los gastos pequeños**: sumados, suelen pesar más de lo que parece.'
  const S = c.S
  if (S) {
    const cur = monthMovs(S, ymOf(c.now)), bc = byCat(cur)
    const extra: string[] = []
    if (bc[0]) extra.push(`Tu mayor gasto este mes es ${bc[0][0]} (${fmt(S, bc[0][1])}). Si lo reduces un 20%, ahorrarías ${fmt(S, bc[0][1] * 0.2)} al mes y ${fmt(S, bc[0][1] * 0.2 * 12)} al año.`)
    const inc = sumT(cur, 'ingreso'), ex = sumT(cur, 'gasto')
    if (inc > 0) extra.push(`Este mes estás ahorrando el ${(((inc - ex) / inc) * 100).toFixed(0)}% de tus ingresos.`)
    const small = cur.filter(m => m.type === 'gasto' && m.amount <= 20)
    if (small.length >= 5) extra.push(`Tienes ${small.length} gastos pequeños (de ${fmt(S, 20)} o menos) que suman ${fmt(S, small.reduce((s, m) => s + m.amount, 0))}.`)
    if (extra.length) t += '\n\n**Con tus datos:**\n' + extra.map(e => '• ' + e).join('\n')
  }
  return t
}

/* ------------------------------------------------------------------ base de conocimiento */
const INTENTS: Intent[] = [
  // ---- charla
  { id: 'greet', maxTokens: 4, kw: [['=hola =holaa =buenas =buenos =buen =hey =ola =saludos', 4]], text: '¡Hola! Soy el **Asistente Aurum**. Puedo explicarte cómo usar la app: movimientos, presupuestos, metas, estadísticas y más. ¿Qué quieres saber?', next: INITIAL_CHIPS },
  { id: 'thanks', maxTokens: 6, kw: [['gracias thanks =vale =listo =genial =perfecto =excelente =ok =okay', 4]], text: '¡Con gusto! Si necesitas algo más sobre Aurum, aquí estoy.', next: ['¿Cómo puedo ahorrar?', '¿Qué muestran las estadísticas?'] },
  { id: 'bye', maxTokens: 5, kw: [['adios chao =bye hasta_luego nos_vemos', 4]], text: '¡Hasta pronto! Cuando quieras volver a preguntar, el botón de ayuda estará aquí abajo.', next: [] },
  { id: 'about_me', kw: [['quien_eres eres_un que_eres que_puedes_hacer que_sabes en_que_me_ayudas =ayuda =ayudame =help que_haces para_que_sirves_el_asistente', 5], ['asistente chatbot bot', 2]], text: 'Soy el **Asistente Aurum**, una ayuda integrada en la app. Funciono **de forma local**: no uso internet, claves ni servicios externos.\n\nPuedo:\n• Explicarte cómo registrar ingresos y gastos, usar presupuestos, metas, estadísticas, exportar e importar.\n• Si activas **“Usar mis datos financieros”**, responder con tus números reales: cuánto gastaste, tu balance, tus presupuestos y el progreso de tus metas.', next: INITIAL_CHIPS },
  { id: 'about_app', kw: [['que_es_aurum para_que_sirve_aurum que_hace_aurum aurum_sirve de_que_trata funciones caracteristicas que_puedo_hacer', 5], ['aurum app aplicacion', 2]], text: '**Aurum** es una app de finanzas personales. Con ella puedes:\n• Ver tu **resumen** (balance, ingresos, gastos y % de ahorro) en **Inicio**.\n• Registrar **ingresos y gastos** y buscarlos o filtrarlos en **Movimientos**.\n• Fijar **presupuestos** mensuales por categoría, con avisos.\n• Crear **metas de ahorro** y aportar a ellas.\n• Analizar tus hábitos en **Estadísticas**.\n• Elegir moneda, **exportar** e **importar** tus datos en **Ajustes**.\n\nTodo se guarda en tu navegador, sin cuenta ni nube.', next: ['¿Cómo registro un gasto?', '¿Cómo funcionan las metas?', '¿Mis datos están seguros?'] },

  // ---- movimientos
  { id: 'add_expense', kw: [['gast compra compre pague pagu pagos consum salio salgo', 3], ['regist agreg anad anot apunt carg ingres meter poner pongo guard cre hago hacer ', 2], ['como donde quiero puedo debo necesito', 1], ['gasto_nuevo nuevo_gasto', 2], ['limit tope presupuest', -4]],
    text: 'Para **registrar un gasto**:\n1. Pulsa el botón verde **“＋ Agregar movimiento”** (abajo a la derecha).\n2. En la parte superior deja marcado **Gasto**.\n3. Escribe el **monto** (mayor que 0), una **descripción** (si la dejas vacía se usa la categoría) y elige la **categoría** y la **fecha**.\n4. Si quieres, en **“Más opciones”** indica el método de pago (Efectivo, Tarjeta, Transferencia u Otro) y una nota.\n5. Pulsa **Guardar**.\n\nCategorías de gasto: ' + EXP.join(', ') + '.', next: ['¿Cómo edito o elimino un movimiento?', '¿Cómo creo un presupuesto?', '¿Cómo registro un ingreso?'] },
  { id: 'add_income', kw: [['ingres sueldo salario cobr cobre gane ganancia sueldo pago_de_sueldo', 3], ['regist agreg anad anot apunt carg meter poner pongo guard cre hago hacer', 2], ['como donde quiero puedo', 1]],
    text: 'Para **registrar un ingreso**:\n1. Pulsa **“＋ Agregar movimiento”** (abajo a la derecha).\n2. Cambia la pestaña superior a **Ingreso**.\n3. Escribe el **monto**, una **descripción**, la **categoría** y la **fecha**.\n4. Pulsa **Guardar**.\n\nCategorías de ingreso: ' + INC.join(', ') + '.\nTus ingresos suben el balance y se usan para calcular tu **% de ahorro** del mes.', next: ['¿Cómo registro un gasto?', '¿Cómo se calcula el porcentaje de ahorro?', '¿Cómo funcionan las metas?'] },
  { id: 'edit_delete', kw: [['edit modific cambi corrig elimin borr quit borrar_movimiento arregl', 4], ['movimiento gasto ingreso registro transaccion', 1], ['equivoc error mal', 2]],
    text: 'Para **editar o eliminar** un movimiento:\n1. Entra a **Movimientos**.\n2. Busca el movimiento (puedes usar el buscador y los filtros).\n3. Pulsa **✎** para editarlo: cambias monto, descripción, categoría, fecha, método de pago o nota, y **Guardar**.\n4. Pulsa **🗑** para eliminarlo; Aurum te pedirá confirmación. **No se puede deshacer.**', next: ['¿Cómo busco o filtro movimientos?', '¿Cómo registro un gasto?'] },
  { id: 'search_filter', kw: [['busc filtr ordenar ordena encontr localiz', 4], ['movimiento historial gasto ingreso', 1], ['fecha rango categoria', 1]],
    text: 'En **Movimientos** tienes:\n• Un **buscador** que revisa la descripción y la nota.\n• Filtro por **categoría** y por **tipo** (ingresos, gastos o ambos).\n• Filtro por fechas **Desde / Hasta**.\n• **Orden**: más recientes, más antiguos, mayor monto o menor monto.\n\nAl pie de la lista verás cuántos movimientos coinciden.', next: ['¿Cómo edito o elimino un movimiento?', '¿Cómo exporto mis datos?'] },
  { id: 'categories', kw: [['categoria categorias rubro tipos_de_gasto', 3], ['cuales cuantas lista que_categorias existen hay', 2]],
    text: 'Aurum trae estas categorías:\n• **Gastos**: ' + EXP.join(', ') + '.\n• **Ingresos**: ' + INC.join(', ') + '.\n\nSe eligen al registrar un movimiento, se usan para filtrar en **Movimientos**, para los **presupuestos** (solo de gastos) y para los gráficos.', next: ['¿Puedo crear mis propias categorías?', '¿Cómo creo un presupuesto?'] },
  { id: 'custom_category', kw: [['categoria categorias', 2], ['crear nueva nuevas propia propias personaliz agregar anadir editar inventar', 4]],
    text: 'Por ahora Aurum **no permite crear ni editar categorías**: usa una lista fija. Si un gasto no encaja, elige **Otros** (o **Otros ingresos**) y explica el detalle en la **descripción** o la **nota**, que luego puedes buscar en Movimientos.', next: ['¿Qué categorías existen?', '¿Cómo busco o filtro movimientos?'] },

  // ---- presupuestos
  { id: 'budgets', kw: [['presupuest limite limites tope maximo_mensual', 4], ['limite limites tope', 3], ['como cre fij defin establec configur pon agreg hago quiero', 2], ['alerta avis 70% 90% 100%', 2]],
    text: 'Para **crear un presupuesto**:\n1. Entra a **Presupuestos**.\n2. En la categoría de gasto que quieras controlar, escribe el **monto máximo mensual**. Se guarda al salir del campo.\n3. Deja el campo vacío para quitar el límite.\n\nEn **“Estado del mes”** verás una barra por categoría con cuánto llevas gastado. Aurum te avisa cuando llegas al **70%**, **90%** y **100%**, y te muestra cuánto te pasaste si lo superas.\n\nEl presupuesto se calcula con los gastos del mes que tengas seleccionado arriba a la derecha.', next: ['¿Cómo puedo ahorrar?', '¿Cómo funcionan las metas?', '¿Qué categorías existen?'] },

  // ---- metas
  { id: 'goals', kw: [['meta metas objetivo objetivos', 3], ['funcion explic que_son para_que_sirve como_trabaj', 2], ['como donde ver veo mostrar', 1]],
    text: 'Las **metas de ahorro** te ayudan a juntar dinero para algo concreto (laptop, viaje, emergencias…):\n1. En **Metas**, pulsa **“＋ Nueva meta”**: nombre, icono, monto objetivo y, si quieres, una fecha límite.\n2. Usa **“＋ Aportar”** para sumar dinero a la meta (sale de tu saldo disponible) o **“Retirar”** para devolverlo.\n3. Cada meta muestra tu avance, cuánto falta y una **fecha estimada** según tu ahorro mensual. Con fecha límite, te dice cuánto ahorrar por mes y por semana.\n4. Al completarla, ¡Aurum lo celebra! 🎉\n\nEl dinero que aportas a una meta se descuenta de tu balance total.', next: ['¿Cómo creo una meta?', '¿Cómo aporto a una meta?', '¿Cómo puedo ahorrar?'] },
  { id: 'goal_create', kw: [['meta metas objetivo', 2], ['cre nueva nuevo agreg anad hacer configur defin fij edit elimin borr', 4]],
    text: 'Para **crear una meta**:\n1. Ve a **Metas** y pulsa **“＋ Nueva meta”**.\n2. Escribe un **nombre**, elige un **icono**, indica el **monto objetivo** (mayor que 0) y, opcionalmente, una **fecha límite**.\n3. Pulsa **Guardar**.\n\nPara **editar** una meta usa **✎** y para **eliminarla** usa **🗑** (el dinero aportado vuelve a tu saldo).', next: ['¿Cómo aporto a una meta?', '¿Cómo funcionan las metas?'] },
  { id: 'goal_contrib', kw: [['aport abon deposit retir devolver sacar', 5], ['meta metas ahorro', 1]],
    text: 'Para **aportar a una meta**:\n1. Ve a **Metas** y pulsa **“＋ Aportar”** en la meta.\n2. Escribe el monto. No puede ser mayor que tu **saldo disponible** (el balance total).\n3. Pulsa **Confirmar**.\n\nPara **retirar**, usa **“Retirar”**: el dinero vuelve a tu saldo y no puedes retirar más de lo ahorrado. Cada meta guarda un **historial** de aportes y retiros.', next: ['¿Cómo funcionan las metas?', '¿Cómo se calcula el balance total?'] },

  // ---- inicio, balance, ahorro, estadísticas, gráficos
  { id: 'home', kw: [['inicio pantalla_principal resumen_financiero dashboard panel', 4], ['donde ver que_muestra', 1]],
    text: 'En **Inicio** ves el **Resumen financiero** del mes seleccionado:\n• Tarjetas: **Balance total**, **Ingresos**, **Gastos**, **Ahorro del mes** y **% de ahorro**, con la comparación contra el mes anterior.\n• Gráfico de **ingresos vs gastos** (6 meses) y **gastos por categoría**.\n• **Resumen inteligente** con consejos y alertas.\n• **Movimientos recientes**, **presupuestos** y **metas**.\n\nPuedes cambiar de mes con el selector de arriba a la derecha.', next: ['¿Cómo se calcula el balance total?', '¿Qué muestran las estadísticas?'] },
  { id: 'balance_explain', kw: [['balance saldo disponible', 3], ['que_es como_se_calcula significa explic calcula donde_veo', 3]],
    text: 'El **Balance total** es el dinero que tienes disponible: **saldo inicial + ingresos − gastos − dinero guardado en metas**. Lo ves en **Inicio**. El saldo inicial lo puedes cambiar en **Ajustes**.', next: ['¿Cómo funcionan las metas?', '¿Cómo cambio mi saldo inicial?'] },
  { id: 'savings_pct', kw: [['porcentaje % tasa', 2], ['ahorr', 2], ['calcul como_se que_es', 2]],
    text: 'El **% de ahorro** es lo que te queda del mes respecto a lo que ingresaste: **(ingresos − gastos) ÷ ingresos**. Lo ves en **Inicio** y en **Estadísticas**. Si en ese mes no registraste ingresos, Aurum muestra “—”.', next: ['¿Cómo puedo ahorrar?', '¿Qué muestran las estadísticas?'] },
  { id: 'stats', kw: [['estadistica estadisticas analisis analiz proyeccion promedio tendencia', 4], ['recomendac', 2]],
    text: 'En **Estadísticas** encuentras, para el mes elegido:\n• **Promedio diario** de gasto y **proyección** a fin de mes.\n• **% ahorrado** y el **mes de mayor gasto**.\n• Gráfico de **gastos por categoría**.\n• **Recomendaciones**, las categorías que **subieron** frente al mes anterior y **posibles gastos recurrentes**.\n\nCon al menos 2 meses de movimientos el análisis es más preciso.', next: ['¿Qué gráficos tiene Aurum?', '¿Cómo puedo ahorrar?'] },
  { id: 'charts', kw: [['grafico graficos grafica barras dona torta diagrama visual', 4]],
    text: 'Aurum tiene dos gráficos principales:\n• **Ingresos vs gastos (6 meses)**, en **Inicio**: barras verdes (ingresos) y rojas (gastos), con el ahorro de cada mes.\n• **Gastos por categoría**, en **Inicio** y **Estadísticas**: un gráfico de dona con la leyenda y el porcentaje de cada categoría.\n\nSe actualizan con el mes que selecciones arriba a la derecha.', next: ['¿Qué muestran las estadísticas?', '¿Cómo cambio de mes?'] },
  { id: 'month', kw: [['mes meses cambiar_de_mes selector', 2], ['cambi selecc elegir ver otro anterior pasado', 3]],
    text: 'Arriba a la derecha de cada pantalla hay un **selector de mes**. Al cambiarlo, el resumen, los gráficos, los presupuestos y las estadísticas se calculan con ese mes. Si registras un movimiento con otra fecha, Aurum cambia automáticamente a ese mes.', next: ['¿Qué muestran las estadísticas?', '¿Cómo creo un presupuesto?'] },
  { id: 'tips', kw: [['ahorr gastar_menos gastando_menos reducir recort economiz', 3], ['como puedo quiero tips consejo consejos ideas mejorar juntar tecnicas recomend', 3], ['dinero plata', 1]], run: tips, next: ['¿Cómo creo un presupuesto?', '¿Cómo funcionan las metas?', '¿Qué muestran las estadísticas?'] },

  // ---- datos, ajustes
  { id: 'export', kw: [['export descarg respald backup copia_de_seguridad csv guardar_mis_datos bajar', 5], ['json excel', 2]],
    text: 'Para **exportar** tus datos, ve a **Ajustes** → sección **“Tus datos”**:\n• **Exportar JSON**: copia completa (movimientos, metas, presupuestos y ajustes). Sirve para respaldo o para pasar tus datos a otro dispositivo.\n• **Exportar CSV**: solo tus movimientos, para abrirlos en Excel u otra hoja de cálculo.\n\nTe recomiendo exportar una copia con regularidad.', next: ['¿Cómo importo mis datos?', '¿Mis datos están seguros?'] },
  { id: 'import', kw: [['import restaur cargar_copia subir recuper', 5], ['json copia respaldo archivo', 2]],
    text: 'Para **importar** datos: **Ajustes** → **“Importar JSON”** y elige el archivo que exportaste antes con Aurum. Solo se admite **JSON**. Antes de continuar te mostrará cuántos movimientos y metas trae, y te pedirá confirmación porque **reemplaza tus datos actuales**.', next: ['¿Cómo exporto mis datos?', '¿Cómo uso Aurum en otro dispositivo?'] },
  { id: 'devices', kw: [['sincroniz nube otro_dispositivo otros_dispositivos celular telefono computadora pc laptop varios_dispositivos cambiar_de_dispositivo cambie_de_celular', 4], ['usar_en_otro pasar_mis_datos', 4]],
    text: 'Aurum **no sincroniza en la nube**: tus datos viven en el navegador de cada dispositivo. Para pasarlos a otro, haz esto:\n1. En el dispositivo original: **Ajustes** → **Exportar JSON**.\n2. En el nuevo: abre Aurum → **Ajustes** → **Importar JSON** y elige el archivo.', next: ['¿Cómo exporto mis datos?', '¿Mis datos están seguros?'] },
  { id: 'settings', kw: [['ajustes configuracion configurar preferencias perfil', 4], ['nombre moneda divisa', 2]],
    text: 'En **Ajustes** puedes:\n• Cambiar tu **nombre**, la **moneda** (soles S/, dólares $ o euros €) y el **saldo inicial**; pulsa **Guardar ajustes**.\n• **Exportar** (JSON o CSV) e **importar** (JSON) tus datos.\n• **Borrar todos los datos** (pide confirmación).', next: ['¿Cómo cambio la moneda?', '¿Cómo exporto mis datos?'] },
  { id: 'currency', kw: [['moneda divisa dolares dolar soles sol euros euro cambiar_moneda', 5]],
    text: 'Para cambiar la **moneda**: **Ajustes** → **Moneda** (Soles S/, Dólares $ o Euros €) → **Guardar ajustes**. Cambia el símbolo con que se muestran los importes; **no convierte** los montos que ya registraste.', next: ['¿Qué hay en Ajustes?'] },
  { id: 'initial', kw: [['saldo_inicial dinero_inicial monto_inicial', 6], ['inicial empezar_con', 3]],
    text: 'El **saldo inicial** es el dinero con el que empiezas, antes de registrar movimientos. Se cambia en **Ajustes** → **Saldo inicial** → **Guardar ajustes**, y forma parte del cálculo del **balance total**.', next: ['¿Cómo se calcula el balance total?'] },
  { id: 'wipe', kw: [['borrar_todo borrar_todos eliminar_todo eliminar_todos reiniciar resetear empezar_de_cero limpiar_todo vaciar', 6], ['borr elimin vaci limpi', 3], ['todo todos toda todas datos', 3]],
    text: 'En **Ajustes** está **“Borrar todos los datos”**. Pide confirmación y elimina todo lo guardado en este navegador (movimientos, metas, presupuestos). **No se puede deshacer**, así que antes conviene **exportar una copia JSON**.', next: ['¿Cómo exporto mis datos?'] },
  { id: 'privacy', kw: [['segur privacidad privados privado confiden seguridad nube servidor guardan guarda almacen donde_se_guardan datos_personales', 4], ['mis_datos datos', 1]],
    text: 'Tus datos se guardan **solo en tu navegador** (IndexedDB, con un respaldo en el almacenamiento local), en este dispositivo. No hay cuenta, ni nube, ni servidores recibiendo tus finanzas. El Asistente también funciona **localmente**: no envía tus preguntas ni tus datos a ningún sitio.\n\nComo no hay copia en la nube, exporta un respaldo con regularidad en **Ajustes**.', next: ['¿Cómo exporto mis datos?', '¿Cómo uso Aurum en otro dispositivo?'] },
  { id: 'offline', kw: [['internet offline conexion wifi sin_conexion sin_internet', 4]],
    text: 'Una vez que Aurum está cargado en tu navegador, tus datos y este asistente funcionan **sin enviar nada por internet**: todo se calcula localmente. Para abrir la página por primera vez sí necesitas conexión.', next: ['¿Mis datos están seguros?'] },
  { id: 'first_time', kw: [['primera_vez empezar comenzar bienvenida tutorial inicio_rapido como_empiezo como_uso como_se_usa guia', 4]],
    text: 'Para empezar con Aurum:\n1. Responde la **bienvenida** (todo es opcional: nombre, dinero disponible, ingreso mensual y objetivo).\n2. Pulsa **“＋ Agregar movimiento”** y registra tus gastos e ingresos.\n3. En **Presupuestos** fija límites para tus categorías principales.\n4. En **Metas** crea algo por lo que ahorrar.\n5. Mira **Inicio** y **Estadísticas** para ver cómo vas.', next: ['¿Cómo registro un gasto?', '¿Cómo creo un presupuesto?', '¿Cómo funcionan las metas?'] },
  { id: 'landing', kw: [['portada landing pagina_de_presentacion', 5]],
    text: 'La **portada** es la página de presentación de Aurum. Desde la app, el botón **“Portada”** (abajo a la izquierda) te lleva de vuelta a ella; en la portada, **“Entrar a Aurum”** abre la app. No modifica tus datos.', next: ['¿Qué es Aurum?'] },
  { id: 'price', kw: [['cuesta costo costos precio precios gratis gratuito gratuita cobran cobra', 6]],
    text: 'Dentro de Aurum no hay planes de pago, suscripciones ni compras: todo lo que ves funciona en tu navegador, y este asistente también es local y sin costo.', next: ['¿Qué es Aurum?', '¿Mis datos están seguros?'] },
  { id: 'unsupported', kw: [['banco bancaria bancos recordatorio recordatorios notificacion notificaciones recurrente recurrentes automatico automatica cuenta_bancaria tarjeta_de_credito compartir familia usuarios varios_usuarios', 4]],
    text: 'Esa función **no existe en Aurum** por ahora. Lo que sí hay: registro manual de movimientos, presupuestos con avisos, metas de ahorro, estadísticas (incluye una detección de **posibles gastos recurrentes**), y exportar/importar tus datos. Todo funciona sin cuenta ni conexión con bancos.', next: ['¿Qué es Aurum?', '¿Cómo registro un gasto?'] },

  // ---- preguntas CON datos (requieren activar el interruptor)
  { id: 'd_spent', data: true, kw: [['cuanto cuanta cuantos gaste gastado gastamos llevo_gastado he_gastado', 3], ['gast', 2], ['=mi =mis', 1]], run: dSpent,
    howto: 'Puedes ver tus gastos del mes en **Inicio** (tarjeta “Gastos”) y el detalle en **Movimientos**, filtrando por tipo “Gastos”.', next: ['¿En qué categoría gasto más?', '¿Cómo van mis presupuestos?', '¿Cuál es mi balance?'] },
  { id: 'd_income', data: true, kw: [['cuanto cuanta gane ganado ingrese ingresado cobre cobrado recibi recibido', 3], ['ingres gan cobr sueldo', 2]], run: dIncome,
    howto: 'Tus ingresos del mes aparecen en **Inicio** (tarjeta “Ingresos”) y el detalle en **Movimientos**, filtrando por tipo “Ingresos”.', next: ['¿Cuánto gasté este mes?', '¿Cuánto he ahorrado?'] },
  { id: 'd_balance', data: true, kw: [['balance saldo disponible dinero plata', 3], ['cuanto cual mi tengo me_queda queda', 3]], run: dBalance,
    howto: 'Tu **balance total** está en **Inicio**, en la primera tarjeta.', next: ['¿Cuánto he ahorrado?', '¿Cómo van mis metas?'] },
  { id: 'd_topcat', data: true, kw: [['en_que_gasto donde_gasto en_que_categoria en_que_se_va en_que_he_gastado categoria rubro', 4], ['gast', 2], ['mas mayor principal top', 2]], run: dTopCat,
    howto: 'En **Inicio** o **Estadísticas** el gráfico **“Gastos por categoría”** muestra en qué gastas más.', next: ['¿Cuál fue mi mayor gasto?', '¿Cómo van mis presupuestos?'] },
  { id: 'd_biggest', data: true, kw: [['mayor mayores maximo caro mas_caro grande mas_grande', 4], ['gasto gastos compra', 2]], run: dBiggest,
    howto: 'En **Movimientos** puedes ordenar por **Mayor monto** y filtrar por “Gastos” para ver tus gastos más grandes.', next: ['¿En qué categoría gasto más?'] },
  { id: 'd_budgets', data: true, kw: [['presupuest', 3], ['van voy estoy estado como_voy como_van excedi supere pase sobrepase cuanto_me_queda me_queda quedan quedo', 4]], run: dBudgets,
    howto: 'El estado de tus presupuestos está en **Presupuestos** → **“Estado del mes”**, y un resumen en **Inicio**.', next: ['¿En qué categoría gasto más?', '¿Cómo creo un presupuesto?'] },
  { id: 'd_goals', data: true, kw: [['meta metas', 3], ['progreso avance avanz como_voy como_van como_estoy cuanto_falta cuanto_llevo cuanto_tengo cuanto_he falta faltan', 4]], run: dGoals,
    howto: 'El progreso de cada meta (monto ahorrado, porcentaje, cuánto falta y fecha estimada) está en **Metas**.', next: ['¿Cómo aporto a una meta?', '¿Cuál es mi balance?'] },
  { id: 'd_savings', data: true, kw: [['ahorr', 3], ['cuanto cuanta he_ahorrado ahorre ahorrado llevo_ahorrado cual_es_mi', 4], ['porcentaje %', 1]], run: dSavings,
    howto: 'Tu **ahorro del mes** y tu **% de ahorro** están en **Inicio** y en **Estadísticas**.', next: ['¿Cómo puedo ahorrar?', '¿Cómo van mis metas?'] },
  { id: 'd_recent', data: true, kw: [['ultimos ultimas recientes reciente ultimo', 4], ['movimiento movimientos gasto gastos ingresos transacciones', 2]], run: dRecent,
    howto: 'Tus movimientos recientes están en **Inicio**, y el historial completo en **Movimientos**.', next: ['¿Cuánto gasté este mes?'] },
  { id: 'd_compare', data: true, kw: [['comparar compar versus vs frente respecto', 3], ['mes_pasado mes_anterior anterior pasado', 2], ['mas_que menos_que', 6]], run: dCompare,
    howto: 'En **Inicio**, las tarjetas de Ingresos y Gastos muestran el cambio contra el mes anterior (▲/▼).', next: ['¿Cuánto gasté este mes?', '¿Cuánto he ahorrado?'] },
  { id: 'd_summary', data: true, kw: [['resumen como_voy como_estoy como_estan como_van_mis_finanzas panorama situacion estado_general', 4], ['mes finanzas datos', 1]], run: dSummary,
    howto: 'Tu resumen del mes está en **Inicio**.', next: ['¿Cómo van mis presupuestos?', '¿Cómo van mis metas?'] },
]

/* ------------------------------------------------------------------ motor */
const THRESHOLD = 4

function score(it: Intent, text: string, tokens: string[]): number {
  if (it.maxTokens && tokens.length > it.maxTokens) return 0
  let s = 0
  for (const [stems, w] of it.kw) if (stems.split(' ').some(st => st && hit(text, tokens, st))) s += w
  return s
}

// Pregunta de datos "de verdad": pide cifras/estado propios, no una explicación de cómo se hace.
const HOW = /^(como (?!voy|van|estoy|estan|me va|vienen)|donde|que es|que son|para que|por que|se puede|puedo)/

export function reply(input: string, state: AurumState | null, now: Date = new Date()): Reply {
  const text = norm(input), tokens = text.split(' ').filter(Boolean)
  if (!tokens.length) return { text: 'Escribe tu pregunta y te ayudo. Por ejemplo: “¿Cómo registro un gasto?”.', chips: FALLBACK_CHIPS }
  const ctx: Ctx = { S: state, q: text, tokens, now }

  let best: Intent | null = null, bestScore = 0
  for (const it of INTENTS) {
    let s = score(it, text, tokens)
    if (it.data && HOW.test(text) && !/(cuanto|cuanta|cuantos|cual es mi|cuales son mis)/.test(text)) s -= 5 // "¿cómo registro mi gasto?" no es consulta de datos
    if (s > bestScore) { best = it; bestScore = s }
  }
  if (!best || bestScore < THRESHOLD) {
    return {
      text: 'No estoy seguro de haber entendido tu pregunta. Pero puedo ayudarte a utilizar Aurum. Puedes preguntarme sobre tus movimientos, presupuestos, metas de ahorro o estadísticas.',
      chips: FALLBACK_CHIPS,
    }
  }
  if (best.data) {
    if (!state) {
      return {
        needsData: true,
        text: 'Para responder con tus números necesito que actives **“Usar mis datos financieros”** (el interruptor de arriba). Se procesa todo localmente en tu dispositivo.\n\nMientras tanto: ' + best.howto,
        chips: best.next || FALLBACK_CHIPS,
      }
    }
    return { text: best.run!(ctx), chips: best.next || FALLBACK_CHIPS }
  }
  return { text: best.run ? best.run(ctx) : best.text!, chips: best.next ?? FALLBACK_CHIPS }
}
