// @ts-nocheck
import './themes.css'
import './styles.css'
import './notifications.css'
import './calendar.css'
import './landing.css'
import './landing'
import './assistant'
import { themePickerHTML, isLight } from './themes'
import { calendarHTML } from './calendar'
import { genAlerts, bellHTML, billsHTML, unread, addNote, nextDue, parseD, fmtDate } from './notifications'
const CI={Sueldo:'💼',Freelance:'💻',Negocio:'🏪',Ventas:'🏷️',Regalos:'🎁','Otros ingresos':'➕'};
const INC=Object.keys(CI);
const EXP=['Alimentación','Transporte','Estudios','Vivienda','Servicios','Salud','Entretenimiento','Compras','Suscripciones','Salidas','Mascotas','Deudas','Otros'];
const COL=['#34e8a0','#2bb6ff','#ffc857','#ff6b6b','#b28dff','#ff9f43','#5eead4','#f472b6','#a3e635','#94a3b8','#fb7185','#38bdf8','#fde68a'];
const COL_L=['#0b9a6a','#1d7fd1','#d99a00','#e04f4f','#8b5cf6','#ea7a1a','#14a39a','#db2f86','#6aa310','#64748b','#e0486a','#0a8fcf','#c9a227']; // más contraste en temas claros
const pal=()=>isLight()?COL_L:COL;
const CUR={PEN:'S/',USD:'$',EUR:'€'};
let S=null,view='inicio',ym=(d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'))(new Date()),flt={q:'',cat:'',type:'',from:'',to:'',sort:'date-d'};
const $=s=>document.querySelector(s);
window.__aurum={get state(){return S},get month(){return ym}}; // solo lectura para el Asistente Aurum (src/assistant.ts)
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const sym=()=>CUR[S.cur]||'S/';
const fmt=n=>(n<0?'-':'')+sym()+' '+Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const lym=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');const today=()=>{const d=new Date();return lym(d)+'-'+String(d.getDate()).padStart(2,'0')};let bad=false;const bc=window.BroadcastChannel?new BroadcastChannel('aurum'):null;
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),1800)}
/* ---- IndexedDB persistence ---- */
let db;
const idb=()=>new Promise((res,rej)=>{const r=indexedDB.open('aurum',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const dbGet=()=>new Promise((res,rej)=>{const q=db.transaction('kv').objectStore('kv').get('state');q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)});
function save(){setSt('Guardando…');let ls=false;try{localStorage.setItem('aurum',JSON.stringify(S));ls=true}catch(e){}return new Promise(res=>{try{const tx=db.transaction('kv','readwrite');tx.objectStore('kv').put(JSON.parse(JSON.stringify(S)),'state');tx.oncomplete=()=>{bad=false;setSt('✓ Datos guardados');bc&&bc.postMessage(1);res()};tx.onerror=()=>{bad=!ls;setSt(ls?'✓ Datos guardados (respaldo local)':'⚠ Error al guardar');if(bad)toast('No se pudo guardar. Exporta una copia.');res()}}catch(e){bad=!ls;setSt(ls?'✓ Datos guardados (respaldo local)':'⚠ Error al guardar');if(bad)toast('No se pudo guardar. Exporta una copia.');res()}})}
function setSt(t){const e=$('#st');if(e)e.textContent=t}
const blank=()=>({v:1,name:'',cur:'PEN',initial:0,income:0,goalText:'',onboarded:false,movs:[],budgets:{},goals:[],bills:[],alerts:{v:1,items:[],seen:{}}});
/* ---- calculations ---- */
const inM=(m,k)=>m.date.slice(0,7)===k;
const sum=(a,t)=>Math.round(a.filter(m=>m.type===t).reduce((s,m)=>s+m.amount,0)*100)/100;
const prevYm=k=>{const[y,m]=k.split('-').map(Number);const d=new Date(y,m-2,1);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')};
const monthMovs=k=>S.movs.filter(m=>inM(m,k));
const byCat=a=>{const o={};a.filter(m=>m.type==='gasto').forEach(m=>o[m.cat]=(o[m.cat]||0)+m.amount);return Object.entries(o).sort((a,b)=>b[1]-a[1])};
const balance=()=>Math.round((S.initial+sum(S.movs,'ingreso')-sum(S.movs,'gasto')-S.goals.reduce((s,g)=>s+g.saved,0))*100)/100;
const pct=(a,b)=>b?((a-b)/b*100):null;
const delta=(a,b,inv)=>{const p=pct(a,b);if(p===null)return'';const good=inv?p<=0:p>=0;return`<small class="${good?'up':'dn'}">${p>=0?'▲':'▼'} ${Math.abs(p).toFixed(0)}% vs mes anterior</small>`};
function insights(){const k=ym,cur=monthMovs(k),prv=monthMovs(prevYm(k)),T=[];
 const inc=sum(cur,'ingreso'),ex=sum(cur,'gasto'),pe=sum(prv,'gasto');
 if(!cur.length)return[['','Registra tus primeros movimientos para ver análisis basados en tus datos.']];
 if(prv.length&&pe){const d=ex-pe;T.push([d>0?'w':'',`Este mes gastaste ${fmt(Math.abs(d))} ${d>0?'más':'menos'} que el mes pasado.`])}
 const bc=byCat(cur);if(bc[0])T.push(['',`Tu mayor gasto este mes es ${esc(bc[0][0])} (${fmt(bc[0][1])}).`]);
 if(inc>0)T.push(['',`Este mes ahorraste el ${((inc-ex)/inc*100).toFixed(0)}% de tus ingresos.`]);
 const now=new Date(),isNow=k===lym(now);
 if(isNow&&ex>0){const dm=new Date(now.getFullYear(),now.getMonth()+1,0).getDate(),proj=ex/now.getDate()*dm;T.push(['w',`A este ritmo terminarás el mes gastando aprox. ${fmt(proj)} (promedio diario: ${fmt(ex/now.getDate())}).`])}
 Object.entries(S.budgets).forEach(([c,b])=>{const s=(bc.find(x=>x[0]===c)||[0,0])[1];if(b>0&&s/b>=.7)T.push([s/b>=.9?'d':'w',s>b?`Superaste tu presupuesto de ${esc(c)} por ${fmt(s-b)}.`:`Ya usaste el ${(s/b*100).toFixed(0)}% de tu presupuesto de ${esc(c)}.`])});
 S.goals.forEach(g=>{if(g.saved<g.target)T.push(['',`Te faltan ${fmt(g.target-g.saved)} para tu meta “${esc(g.name)}”.`])});
 const small=cur.filter(m=>m.type==='gasto'&&m.amount<=20);if(small.length>=5)T.push(['w',`Tienes ${small.length} gastos pequeños (≤ ${fmt(20)}) que suman ${fmt(small.reduce((s,m)=>s+m.amount,0))}.`]);
 if(bc[0]){const x=bc[0][1]*.2;T.push(['',`Si reduces ${esc(bc[0][0])} un 20%, ahorrarías ${fmt(x)} al mes y ${fmt(x*12)} al año.`])}
 return T}
/* ---- views ---- */
const NAV=[['inicio','🏠','Inicio'],['mov','🧾','Movimientos'],['cal','📅','Calendario'],['pres','🎯','Presupuestos'],['metas','🏆','Metas'],['stats','📊','Estadísticas'],['conf','⚙️','Ajustes']];
function renderNav(){$('#nav').innerHTML='<div class="logo">◈ AURUM</div>'+NAV.map(([k,i,l])=>`<button class="${view===k?'on':''}" data-v="${k}"><span>${i}</span>${l}</button>`).join('')+`<div class="nav-thm">${themePickerHTML('c')}</div>`}
function head(t,extra=''){return`<div class="top"><div><h1>${t}</h1><div class="sub">Hola, ${esc(S.name||'bienvenido')} · <span id="st">✓ Datos guardados</span></div></div><div class="row" style="flex:0;flex-wrap:nowrap">${extra}<div class="nw" id="nw">${bellHTML(S,nOpen,nFresh)}</div><input type="month" id="ym" value="${ym}" style="width:auto"></div></div>`}
function bars(){const ks=[];let k=ym;for(let i=0;i<6;i++){ks.unshift(k);k=prevYm(k)}
 const d=ks.map(k=>{const a=monthMovs(k);return[k,sum(a,'ingreso'),sum(a,'gasto')]});const mx=Math.max(1,...d.flatMap(x=>[x[1],x[2]]));
 return`<svg viewBox="0 0 360 170" width="100%"><g>${d.map((x,i)=>{const h1=x[1]/mx*120,h2=x[2]/mx*120,X=i*60+8;return`<rect x="${X}" y="${135-h1}" width="20" height="${h1}" rx="4" style="fill:var(--g)"/><rect x="${X+22}" y="${135-h2}" width="20" height="${h2}" rx="4" style="fill:var(--r)"/><text x="${X+21}" y="155" style="fill:var(--m)" font-size="10" text-anchor="middle">${x[0].slice(2)}</text><text x="${X+21}" y="${Math.min(135-Math.max(h1,h2)-4,130)}" style="fill:var(--t)" font-size="9" text-anchor="middle">${x[1]-x[2]>=0?'+':'−'}${Math.abs(x[1]-x[2]).toFixed(0)}</text>`}).join('')}</g></svg><div class="sub"><span class="up">■</span> Ingresos <span class="dn">■</span> Gastos · número = ahorro del mes</div>`}
function donut(bc){if(!bc.length)return'<div class="empty">Aún no hay gastos este mes.</div>';const t=bc.reduce((s,x)=>s+x[1],0);let a=0;const g=bc.map((x,i)=>{const s=a;a+=x[1]/t*100;return`${pal()[i%COL.length]} ${s}% ${a}%`}).join(',');
 return`<div class="donut" style="background:conic-gradient(${g})"></div><div class="leg">${bc.slice(0,6).map((x,i)=>`<span><i style="background:${pal()[i]}"></i>${esc(x[0])} · ${fmt(x[1])} (${(x[1]/t*100).toFixed(0)}%)</span>`).join('')}</div>`}
function movRow(m,act=true){return`<tr><td>${CI[m.cat]||'🧾'} <b>${esc(m.desc)}</b><br><span class="sub">${esc(m.cat)} · ${m.date}${m.pay?' · '+esc(m.pay):''}</span></td><td class="${m.type==='ingreso'?'up':'dn'}" style="white-space:nowrap;text-align:right">${m.type==='ingreso'?'+':'−'}${fmt(m.amount)}</td>${act?`<td style="white-space:nowrap"><button class="gh" data-ed="${m.id}" title="Editar">✎</button> <button class="gh" data-del="${m.id}" title="Eliminar">🗑</button></td>`:''}</tr>`}
function vInicio(){const cur=monthMovs(ym),prv=monthMovs(prevYm(ym)),inc=sum(cur,'ingreso'),ex=sum(cur,'gasto'),sv=inc-ex,pi=sum(prv,'ingreso'),pe=sum(prv,'gasto');
 const has=prv.length>0,rate=inc?sv/inc*100:0;
 const k=(l,v,d,c='')=>`<div class="card kpi"><small>${l}</small><b class="${c}">${v}</b>${d}</div>`;
 const rec=[...cur].sort((a,b)=>b.date.localeCompare(a.date)||b.ts-a.ts).slice(0,6);
 const bud=Object.entries(S.budgets).filter(([,v])=>v>0);const bc=byCat(cur);
 return head('Resumen financiero')+`<div class="grid c5">${k('Balance total',fmt(balance()),'<small class="sub">disponible acumulado</small>',balance()<0?'dn':'')}${k('Ingresos',fmt(inc),has?delta(inc,pi):'','up')}${k('Gastos',fmt(ex),has?delta(ex,pe,1):'','dn')}${k('Ahorro del mes',fmt(sv),'',sv<0?'dn':'up')}${k('% de ahorro',inc?rate.toFixed(1)+'%':'—','<small class="sub">de tus ingresos</small>',rate<0?'dn':'up')}</div>
 <div class="grid c2" style="margin-top:14px"><div class="card"><h2>Ingresos vs gastos (6 meses)</h2>${bars()}</div><div class="card"><h2>Gastos por categoría</h2>${donut(bc)}</div></div>
 <div class="grid c2" style="margin-top:14px"><div class="card"><h2>💡 Resumen inteligente</h2>${insights().map(t=>`<div class="tip ${t[0]}">${t[1]}</div>`).join('')}</div>
 <div class="card"><h2>Movimientos recientes</h2>${rec.length?`<table>${rec.map(m=>movRow(m,false)).join('')}</table>`:'<div class="empty">Sin movimientos en este mes.<br>Pulsa “Agregar movimiento” para registrar el primero.</div>'}</div></div>
 <div class="grid c2" style="margin-top:14px"><div class="card"><h2>Presupuestos</h2>${bud.length?bud.slice(0,4).map(([c,b])=>budBar(c,b,bc)).join(''):'<div class="empty">Define límites por categoría en “Presupuestos”.</div>'}</div>
 <div class="card"><h2>Metas de ahorro</h2>${S.goals.length?S.goals.slice(0,3).map(g=>`<div style="margin:10px 0">${g.icon} ${esc(g.name)} <span class="sub">${fmt(g.saved)} / ${fmt(g.target)}</span><div class="bar"><i style="width:${Math.min(100,g.saved/g.target*100)}%"></i></div></div>`).join(''):'<div class="empty">Crea tu primera meta en “Metas”.</div>'}</div></div>`}
function budBar(c,b,bc){const s=(bc.find(x=>x[0]===c)||[0,0])[1],p=s/b*100,col=p>=100?'var(--r)':p>=70?'var(--y)':'var(--g)';
 const msg=s>b?`Excedido por ${fmt(s-b)}`:p>=100?'Presupuesto agotado':p>=90?'⚠ Alerta: casi agotado':p>=70?'Atención: vas al 70%+':`Quedan ${fmt(b-s)}`;
 return`<div style="margin:12px 0"><div class="row" style="justify-content:space-between"><span>${esc(c)}</span><span class="sub" style="text-align:right">${fmt(s)} / ${fmt(b)} · ${p.toFixed(0)}%</span></div><div class="bar"><i style="width:${Math.min(100,p)}%;background:${col}"></i></div><small style="color:${col}">${msg}</small></div>`}
function vMov(){let a=S.movs.filter(m=>(!flt.q||(m.desc+m.note).toLowerCase().includes(flt.q.toLowerCase()))&&(!flt.cat||m.cat===flt.cat)&&(!flt.type||m.type===flt.type)&&(!flt.from||m.date>=flt.from)&&(!flt.to||m.date<=flt.to));
 const[sk,sd]=flt.sort.split('-');a.sort((x,y)=>{const r=sk==='date'?x.date.localeCompare(y.date)||x.ts-y.ts:x.amount-y.amount;return sd==='d'?-r:r});
 const all=[...INC,...EXP];
 return head('Movimientos')+`<div class="card"><div class="row"><input id="fq" placeholder="🔍 Buscar…" value="${esc(flt.q)}"><select id="fcat"><option value="">Todas las categorías</option>${all.map(c=>`<option ${flt.cat===c?'selected':''}>${c}</option>`).join('')}</select><select id="ftype"><option value="">Ingresos y gastos</option><option value="ingreso" ${flt.type==='ingreso'?'selected':''}>Ingresos</option><option value="gasto" ${flt.type==='gasto'?'selected':''}>Gastos</option></select></div>
 <div class="row" style="margin-top:8px"><input type="date" id="ff" value="${flt.from}" title="Desde"><input type="date" id="ft" value="${flt.to}" title="Hasta"><select id="fs">${[['date-d','Más recientes'],['date-a','Más antiguos'],['amt-d','Mayor monto'],['amt-a','Menor monto']].map(([v,l])=>`<option value="${v}" ${flt.sort===v?'selected':''}>${l}</option>`).join('')}</select></div>
 <div class="scroll" style="margin-top:10px">${a.length?`<table>${a.map(m=>movRow(m)).join('')}</table><div class="sub" style="margin-top:8px">${a.length} movimiento(s)</div>`:`<div class="empty">${S.movs.length?'Ningún movimiento coincide con los filtros.':'Aquí aparecerá tu historial.<br>Empieza con el botón “＋ Agregar movimiento”.'}</div>`}</div></div>`}
function vPres(){const bc=byCat(monthMovs(ym));
 return head('Presupuestos')+`<div class="card"><p class="sub">Define cuánto quieres gastar al mes por categoría. Verás el avance en cada barra y recibirás una notificación al llegar al 80% y al superar el límite.</p><div class="grid c2">${EXP.map(c=>`<div><label>${c}</label><input type="number" min="0" step="10" data-bud="${c}" placeholder="Sin límite" value="${S.budgets[c]||''}"></div>`).join('')}</div></div>
 <div class="card" style="margin-top:14px"><h2>Estado del mes</h2>${Object.entries(S.budgets).filter(([,v])=>v>0).map(([c,b])=>budBar(c,b,bc)).join('')||'<div class="empty">Escribe un monto arriba para crear tu primer presupuesto.</div>'}</div>`+billsHTML(S,fmt)}
function vMetas(){return head('Metas de ahorro','<button class="btn" id="newGoal" style="flex:0;white-space:nowrap">＋ Nueva meta</button>')+(S.goals.length?`<div class="grid c2">${S.goals.map(g=>{const p=Math.min(100,g.saved/g.target*100),rem=Math.max(0,g.target-g.saved);
 const mo=S.movs.length?monthlySave():0;let est='';if(rem===0)est='🎉 ¡Meta alcanzada!';else if(mo>0)est='Fecha estimada: '+new Date(Date.now()+rem/mo*30.4*864e5).toLocaleDateString('es-PE',{month:'long',year:'numeric'})+' (según tu ahorro mensual de '+fmt(mo)+')';else est='Registra ingresos y gastos para estimar la fecha.';
 let need='';if(g.deadline&&rem>0){const d=(new Date(g.deadline)-Date.now())/864e5;need=d>0?`Para llegar a tiempo: ${fmt(rem/(d/30.4))}/mes o ${fmt(rem/(d/7))}/semana.`:'La fecha límite ya pasó.'}
 return`<div class="card"><div class="row" style="justify-content:space-between"><h2 style="font-size:20px">${g.icon} ${esc(g.name)}</h2><span><button class="gh" data-ge="${g.id}">✎</button> <button class="gh" data-gd="${g.id}">🗑</button></span></div><b class="up" style="font-size:22px">${fmt(g.saved)}</b> <span class="sub">de ${fmt(g.target)} · faltan ${fmt(rem)}</span><div class="bar" style="margin:10px 0"><i style="width:${p}%"></i></div><div class="sub">${p.toFixed(0)}% · ${est}</div>${need?`<div class="tip">${need}</div>`:''}<div class="row" style="margin-top:10px"><button class="btn" data-ga="${g.id}">＋ Aportar</button><button class="gh" data-gw="${g.id}">Retirar</button></div>${g.log.length?`<details style="margin-top:8px"><summary class="sub">Historial (${g.log.length})</summary>${g.log.slice().reverse().slice(0,15).map(l=>`<div class="sub">${l.date} · <span class="${l.amt>0?'up':'dn'}">${l.amt>0?'+':''}${fmt(l.amt)}</span></div>`).join('')}</details>`:''}</div>`}).join('')}</div>`:'<div class="card empty">Aún no tienes metas.<br>Crea una (laptop, viaje, emergencias…) y sigue tu progreso.</div>')}
function monthlySave(){const ks=[...new Set(S.movs.map(m=>m.date.slice(0,7)))];if(!ks.length)return 0;return Math.max(0,(sum(S.movs,'ingreso')-sum(S.movs,'gasto'))/ks.length)}
function vStats(){const cur=monthMovs(ym),ex=sum(cur,'gasto'),inc=sum(cur,'ingreso'),bc=byCat(cur),pb=byCat(monthMovs(prevYm(ym)));
 const up=bc.filter(([c,v])=>{const p=(pb.find(x=>x[0]===c)||[0,0])[1];return p>0&&v>p*1.1}).map(([c,v])=>{const p=pb.find(x=>x[0]===c)[1];return`${esc(c)}: ${fmt(v)} (+${((v-p)/p*100).toFixed(0)}%)`});
 const months={};S.movs.filter(m=>m.type==='gasto').forEach(m=>{const k=m.date.slice(0,7);months[k]=(months[k]||0)+m.amount});const top=Object.entries(months).sort((a,b)=>b[1]-a[1])[0];
 const subs=Object.entries(S.movs.filter(m=>m.type==='gasto').reduce((o,m)=>{const k=m.desc.trim().toLowerCase()+'|'+m.amount;(o[k]=o[k]||new Set()).add(m.date.slice(0,7));return o},{})).filter(([,s])=>s.size>=2);
 const now=new Date(),isNow=ym===lym(now),dm=new Date(+ym.slice(0,4),+ym.slice(5),0).getDate(),days=isNow?now.getDate():dm;
 return head('Estadísticas')+`<div class="grid c5"><div class="card kpi"><small>Promedio diario</small><b>${fmt(ex/days)}</b></div><div class="card kpi"><small>Proyección fin de mes</small><b>${fmt(ex/days*dm)}</b></div><div class="card kpi"><small>% ahorrado</small><b>${inc?((inc-ex)/inc*100).toFixed(1)+'%':'—'}</b></div><div class="card kpi"><small>Mes de mayor gasto</small><b>${top?top[0]:'—'}</b><small>${top?fmt(top[1]):''}</small></div></div>
 <div class="grid c2" style="margin-top:14px"><div class="card"><h2>Gastos por categoría</h2>${donut(bc)}</div><div class="card"><h2>Recomendaciones</h2>${insights().map(t=>`<div class="tip ${t[0]}">${t[1]}</div>`).join('')}${up.length?`<div class="tip w"><b>Subieron vs. mes anterior:</b><br>${up.join('<br>')}</div>`:''}${subs.length?`<div class="tip"><b>Posibles gastos recurrentes:</b> ${subs.map(([k])=>esc(k.split('|')[0])).join(', ')}</div>`:''}${S.movs.length<10?'<div class="tip w">Con más movimientos (al menos 2 meses) el análisis será más preciso.</div>':''}</div></div>`}
function vConf(){return head('Ajustes')+`<div class="grid c2"><div class="card"><h2>Perfil</h2><label>Nombre</label><input id="cn" value="${esc(S.name)}"><label>Moneda</label><select id="cc">${Object.keys(CUR).map(c=>`<option ${S.cur===c?'selected':''}>${c}</option>`).join('')}</select><label>Saldo inicial</label><input id="ci" type="number" step="0.01" value="${S.initial}"><button class="btn" id="cs" style="margin-top:14px">Guardar ajustes</button></div>
 <div class="card"><h2>Tus datos</h2><div class="tip">🔒 Tus datos se guardan <b>solo en este navegador</b> (IndexedDB), en este dispositivo. No hay sincronización en la nube. Exporta copias de seguridad con regularidad.</div><div class="row" style="margin-top:10px"><button class="gh" id="ej">Exportar JSON</button><button class="gh" id="ec">Exportar CSV</button><button class="gh" id="ei">Importar JSON</button></div><input type="file" id="fi" accept=".json" hidden><hr style="border-color:var(--b);margin:16px 0"><button class="gh" id="wipe" style="color:var(--r)">Borrar todos los datos</button></div><div class="card" style="grid-column:1/-1"><h2>Apariencia</h2><p class="sub">Elige el tema de color. Se guarda en este dispositivo.</p>${themePickerHTML('f')}</div></div>`}
function render(){if(syncAlerts())save();renderNav();const V={inicio:vInicio,mov:vMov,cal:vCal,pres:vPres,metas:vMetas,stats:vStats,conf:vConf};$('#main').innerHTML=V[view]();nFresh=false;setSt(bad?'⚠ Sin guardar: exporta una copia':'✓ Datos guardados')}
/* ---- dialogs ---- */
const D=$('#dlg');
function openD(h){D.innerHTML=h;D.showModal()}
function movForm(m){m=m||{type:'gasto',date:today(),pay:'Efectivo',cat:'Alimentación'};
 openD(`<h2>${m.id?'Editar':'Nuevo'} movimiento</h2><div class="seg" id="tp"><button type="button" data-t="gasto" class="${m.type==='gasto'?'on':''}">Gasto</button><button type="button" data-t="ingreso" class="${m.type==='ingreso'?'on':''}">Ingreso</button></div>
 <label>Monto</label><input id="fa" type="number" step="0.01" min="0" inputmode="decimal" value="${m.amount||''}" placeholder="0.00" autofocus><label>Descripción</label><input id="fd" maxlength="80" value="${esc(m.desc||'')}" placeholder="Ej. Almuerzo">
 <div class="row"><div><label>Categoría</label><select id="fc"></select></div><div><label>Fecha</label><input id="fdt" type="date" value="${m.date}"></div></div>
 <details style="margin-top:8px"><summary class="sub">Más opciones</summary><label>Método de pago</label><select id="fp">${['Efectivo','Tarjeta','Transferencia','Otro'].map(p=>`<option ${m.pay===p?'selected':''}>${p}</option>`).join('')}</select><label>Nota</label><input id="fn" value="${esc(m.note||'')}"></details>
 <div id="er" class="dn" style="min-height:20px;margin-top:8px"></div><div class="row"><button class="gh" id="x">Cancelar</button><button class="btn" id="ok">Guardar</button></div>`);
 let tp=m.type;const fill=()=>{$('#fc').innerHTML=(tp==='gasto'?EXP:INC).map(c=>`<option ${m.cat===c?'selected':''}>${c}</option>`).join('')};fill();
 $('#tp').onclick=e=>{const t=e.target.dataset.t;if(!t)return;tp=t;m.cat=null;[...$('#tp').children].forEach(b=>b.classList.toggle('on',b.dataset.t===t));fill()};
 $('#x').onclick=()=>D.close();
 $('#ok').onclick=async()=>{const amt=parseFloat($('#fa').value),desc=$('#fd').value.trim()||$('#fc').value,date=$('#fdt').value;
  if(!(amt>0))return $('#er').textContent='Ingresa un monto mayor que 0.';if(!date)return $('#er').textContent='Elige una fecha.';
  const o={type:tp,amount:Math.round(amt*100)/100,desc,cat:$('#fc').value,date,pay:$('#fp').value,note:$('#fn').value};
  if(m.id)Object.assign(S.movs.find(x=>x.id===m.id),o);else S.movs.push({id:uid(),ts:Date.now(),...o});
  D.close();ym=date.slice(0,7);await save();render();toast(m.id?'Movimiento actualizado':'Movimiento guardado')}}
function goalForm(g){g=g||{icon:'🎯'};openD(`<h2>${g.id?'Editar':'Nueva'} meta</h2><label>Nombre</label><input id="gn" value="${esc(g.name||'')}" placeholder="Ej. Laptop"><label>Icono</label><select id="gi">${['🎯','💻','📱','✈️','🛟','🎓','🏠','🚗','🎁'].map(i=>`<option ${g.icon===i?'selected':''}>${i}</option>`).join('')}</select><label>Monto objetivo</label><input id="gt" type="number" min="1" value="${g.target||''}"><label>Fecha límite (opcional)</label><input id="gd" type="date" value="${g.deadline||''}"><div id="er" class="dn" style="min-height:20px"></div><div class="row"><button class="gh" id="x">Cancelar</button><button class="btn" id="ok">Guardar</button></div>`);
 $('#x').onclick=()=>D.close();$('#ok').onclick=async()=>{const n=$('#gn').value.trim(),t=parseFloat($('#gt').value);if(!n||!(t>0))return $('#er').textContent='Ponle nombre y un monto objetivo mayor que 0.';
  const o={name:n,icon:$('#gi').value,target:t,deadline:$('#gd').value};if(g.id)Object.assign(S.goals.find(x=>x.id===g.id),o);else S.goals.push({id:uid(),saved:0,log:[],...o});D.close();await save();render();toast('Meta guardada')}}
function contrib(g,sign){openD(`<h2>${sign>0?'Aportar a':'Retirar de'} “${esc(g.name)}”</h2><p class="sub">${sign>0?`Disponible: ${fmt(balance())}`:`En la meta: ${fmt(g.saved)}`}</p><input id="ga" type="number" step="0.01" min="0" placeholder="Monto"><div id="er" class="dn" style="min-height:20px"></div><div class="row"><button class="gh" id="x">Cancelar</button><button class="btn" id="ok">Confirmar</button></div>`);
 $('#x').onclick=()=>D.close();$('#ok').onclick=async()=>{const a=Math.round(parseFloat($('#ga').value)*100)/100;if(!(a>0))return $('#er').textContent='Ingresa un monto válido.';
  if(sign>0&&a>balance())return $('#er').textContent='No tienes ese saldo disponible.';if(sign<0&&a>g.saved)return $('#er').textContent='No puedes retirar más de lo ahorrado.';
  const was=g.saved<g.target;g.saved=Math.round((g.saved+sign*a)*100)/100;g.log.push({date:today(),amt:sign*a});D.close();await save();render();
  if(was&&g.saved>=g.target){toast('🎉 ¡Meta alcanzada!');confetti()}else toast('Listo')}}
function confetti(){for(let i=0;i<40;i++){const e=document.createElement('i');e.style.cssText=`position:fixed;left:${Math.random()*100}vw;top:-10px;width:8px;height:12px;background:${COL[i%9]};z-index:99;transition:transform 1.8s ease-in,opacity 1.8s;pointer-events:none`;document.body.appendChild(e);requestAnimationFrame(()=>{e.style.transform=`translateY(105vh) rotate(${Math.random()*720}deg)`;e.style.opacity=0});setTimeout(()=>e.remove(),1900)}}
function confirmD(msg,fn){openD(`<h2>Confirmar</h2><p>${msg}</p><div class="row"><button class="gh" id="x">Cancelar</button><button class="btn" id="ok" style="background:var(--r);color:var(--on-r)">Confirmar</button></div>`);$('#x').onclick=()=>D.close();$('#ok').onclick=async()=>{D.close();await fn()}}
function welcome(){openD(`<h2>◈ Bienvenido a Aurum</h2><p class="sub">Tres datos y empiezas. Todo es opcional.</p><label>¿Cómo quieres que te llamemos?</label><input id="wn"><label>¿Cuánto dinero tienes disponible ahora? (opcional)</label><input id="wi" type="number" step="0.01"><label>¿Cuánto ganas al mes aprox.? (opcional)</label><input id="wg" type="number"><label>Tu principal objetivo de ahorro (opcional)</label><input id="wo" placeholder="Ej. Comprar una laptop"><div class="row" style="margin-top:14px"><button class="btn" id="ok">Comenzar</button></div>`);D.oncancel=e=>e.preventDefault();
 $('#ok').onclick=async()=>{S.name=$('#wn').value.trim();S.initial=parseFloat($('#wi').value)||0;S.income=parseFloat($('#wg').value)||0;const o=$('#wo').value.trim();if(o)S.goals.push({id:uid(),name:o,icon:'🎯',target:1000,saved:0,log:[],deadline:''});S.onboarded=true;D.oncancel=null;D.close();await save();render();if(o)toast('Meta creada: ajusta el monto en “Metas”')}}
/* ---- export/import ---- */
function dl(name,txt,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type}));a.download=name;a.click()}
/* ---- events ---- */
document.addEventListener('click',async e=>{const t=e.target.closest('button');if(!t)return;const d=t.dataset;
 if(d.v){view=d.v;render();scrollTo(0,0)}
 else if(t.id==='fab')movForm();
 else if(d.ed)movForm({...S.movs.find(m=>m.id===d.ed)});
 else if(d.del)confirmD('¿Eliminar este movimiento? No se puede deshacer.',async()=>{S.movs=S.movs.filter(m=>m.id!==d.del);await save();render();toast('Eliminado')});
 else if(t.id==='newGoal')goalForm();
 else if(d.ge)goalForm({...S.goals.find(g=>g.id===d.ge)});
 else if(d.gd)confirmD('¿Eliminar esta meta? El dinero aportado volverá a tu saldo.',async()=>{S.goals=S.goals.filter(g=>g.id!==d.gd);await save();render()});
 else if(d.ga)contrib(S.goals.find(g=>g.id===d.ga),1);
 else if(d.gw)contrib(S.goals.find(g=>g.id===d.gw),-1);
 else if(t.id==='cs'){S.name=$('#cn').value.trim();S.cur=$('#cc').value;S.initial=parseFloat($('#ci').value)||0;await save();render();toast('Ajustes guardados')}
 else if(t.id==='ej')dl('aurum-backup-'+today()+'.json',JSON.stringify(S,null,1),'application/json');
 else if(t.id==='ec'){const q=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};dl('movimientos-'+today()+'.csv','\ufeffFecha,Tipo,Categoría,Descripción,Monto,Método,Nota\n'+S.movs.map(m=>[m.date,m.type,m.cat,m.desc,m.amount,m.pay,m.note].map(q).join(',')).join('\n'),'text/csv')}
 else if(t.id==='ei')$('#fi').click();
 else if(t.id==='wipe')confirmD('Se borrarán TODOS tus datos de este navegador. ¿Seguro?',async()=>{S=blank();await save();view='inicio';render();welcome()});
});
document.addEventListener('change',async e=>{const t=e.target;
 if(t.id==='ym'&&t.value){ym=t.value;render()}
 else if(t.dataset.bud!==undefined){const v=parseFloat(t.value);if(v>0)S.budgets[t.dataset.bud]=v;else delete S.budgets[t.dataset.bud];await save();render();toast('Presupuesto actualizado')}
 else if(t.id==='fi'){const f=t.files[0];if(!f)return;try{const j=JSON.parse(await f.text());if(!j||!Array.isArray(j.movs)||!Array.isArray(j.goals))throw 0;
  confirmD(`Se reemplazarán tus datos actuales por la copia (${j.movs.length} movimientos, ${j.goals.length} metas). ¿Continuar?`,async()=>{const seen=new Set();const IC=['🎯','💻','📱','✈️','🛟','🎓','🏠','🚗','🎁'],DR=/^\d{4}-\d\d-\d\d$/;j.movs=j.movs.filter(m=>m&&m.id&&!seen.has(String(m.id))&&seen.add(String(m.id))&&m.amount>0&&DR.test(m.date)&&(m.type==='ingreso'||m.type==='gasto')).map(m=>({...m,id:String(m.id),amount:+m.amount,desc:String(m.desc||''),cat:String(m.cat||'Otros'),ts:+m.ts||0}));j.goals=j.goals.filter(g=>g&&+g.target>0).map(g=>({id:String(g.id||uid()),name:String(g.name||''),icon:IC.includes(g.icon)?g.icon:'🎯',target:+g.target,saved:+g.saved||0,deadline:DR.test(g.deadline)?g.deadline:'',log:(Array.isArray(g.log)?g.log:[]).map(l=>({date:String(l.date||'').replace(/[^0-9-]/g,'').slice(0,10),amt:+l.amt||0}))}));j.budgets=Object.fromEntries(Object.entries(j.budgets&&typeof j.budgets==='object'?j.budgets:{}).filter(([,v])=>+v>0).map(([k,v])=>[k,+v]));if(!CUR[j.cur])j.cur='PEN';j.initial=+j.initial||0;j.name=String(j.name||'');S={...blank(),...j,onboarded:true};if(!j.alerts)delete S.alerts;await save();render();toast('Copia importada')})}catch{toast('Archivo no válido')}t.value=''}
 else if(['fcat','ftype','ff','ft','fs'].includes(t.id)){flt[{fcat:'cat',ftype:'type',ff:'from',ft:'to',fs:'sort'}[t.id]]=t.value;render()}});
document.addEventListener('input',e=>{if(e.target.id==='fq'){flt.q=e.target.value;const p=e.target.selectionStart;render();const i=$('#fq');i.focus();i.setSelectionRange(p,p)}});
/* ---- notificaciones, pagos próximos y tema (src/notifications.ts, src/themes.ts) ---- */
let nOpen=false,nFresh=false;
function refreshBell(){const e=$('#nw');if(e)e.innerHTML=bellHTML(S,nOpen,nFresh);nFresh=false}
function syncAlerts(){const n0=S.alerts?unread(S):0;const ch=genAlerts(S,fmt);if(ch&&unread(S)>n0)nFresh=true;return ch}
function recheck(){if(!S)return;if(syncAlerts()){save();refreshBell()}} // p. ej. cuando cambia el día con la pestaña abierta
setInterval(recheck,36e5);document.addEventListener('visibilitychange',()=>{if(!document.hidden)recheck()});
window.addEventListener('aurum:theme',()=>{if(S)render()}); // repinta gráficos con la paleta del tema
const BILLS=['Internet','Agua','Luz','Alquiler','Suscripción','Teléfono','Gas','Tarjeta de crédito'];
function billForm(b){b=b||{rec:'monthly',due:today()};
 openD(`<h2>${b.id?'Editar':'Nuevo'} pago próximo</h2><label>Nombre</label><input id="bn" list="bl" maxlength="40" value="${esc(b.name||'')}" placeholder="Ej. Internet"><datalist id="bl">${BILLS.map(x=>`<option value="${x}">`).join('')}</datalist>
 <div class="row"><div><label>Monto (opcional)</label><input id="bam" type="number" step="0.01" min="0" inputmode="decimal" value="${b.amount||''}"></div><div><label>Próximo vencimiento</label><input id="bdt" type="date" value="${b.due}"></div></div>
 <label>Se repite</label><select id="brec">${[['once','Una sola vez'],['monthly','Cada mes'],['yearly','Cada año']].map(([v,l])=>`<option value="${v}" ${b.rec===v?'selected':''}>${l}</option>`).join('')}</select>
 <div id="er" class="dn" style="min-height:20px;margin-top:8px"></div><div class="row"><button class="gh" id="x">Cancelar</button><button class="btn" id="ok">Guardar</button></div>`);
 $('#x').onclick=()=>D.close();
 $('#ok').onclick=async()=>{const n=$('#bn').value.trim(),date=$('#bdt').value,am=parseFloat($('#bam').value);
  if(!n)return $('#er').textContent='Escribe el nombre del pago.';if(!parseD(date))return $('#er').textContent='Elige la fecha de vencimiento.';
  const o={name:n,amount:am>0?Math.round(am*100)/100:0,due:date,rec:$('#brec').value};
  if(b.id){const x=S.bills.find(y=>y.id===b.id);if(x.due!==date)o.anchor=+date.slice(8);Object.assign(x,o)}else S.bills.push({id:uid(),anchor:+date.slice(8),...o});
  D.close();await save();render();toast('Pago guardado')}}
async function payBill(id){const b=S.bills.find(x=>x.id===id);if(!b)return;const was=b.due,nm=b.name.toLowerCase();
 S.alerts.items.forEach(n=>{if(n.key.startsWith(`p:${id}:${was}:`))n.read=true});
 const nx=nextDue(b);
 if(nx){b.due=nx;addNote(S,`i:paid:${id}:${was}`,'info','Pago registrado',`Registraste el pago de ${nm}. Próximo vencimiento: ${fmtDate(nx)}.`)}
 else{S.bills=S.bills.filter(x=>x.id!==id);addNote(S,`i:paid:${id}:${was}`,'info','Pago registrado',`Registraste el pago de ${nm}.`)}
 await save();render();toast('Pago registrado')}
document.addEventListener('click',async e=>{const t=e.target;if(!S)return;
 if(nOpen&&!t.closest('#nw')){nOpen=false;refreshBell()}
 const b=t.closest('button');if(!b)return;const d=b.dataset,A=S.alerts;
 if(b.id==='bell'){nOpen=!nOpen;refreshBell()}
 else if(d.nr){const n=A.items.find(x=>x.id===d.nr);if(n&&!n.read){n.read=true;refreshBell();await save()}}
 else if(d.nd){A.items=A.items.filter(x=>x.id!==d.nd);refreshBell();await save()}
 else if(b.id==='nra'){A.items.forEach(x=>x.read=true);refreshBell();await save()}
 else if(b.id==='ncl'){A.items=A.items.filter(x=>!x.read);refreshBell();await save()}
 else if(b.id==='newBill')billForm();
 else if(d.be)billForm({...S.bills.find(x=>x.id===d.be)});
 else if(d.bx)confirmD('¿Eliminar este pago próximo?',async()=>{S.bills=S.bills.filter(x=>x.id!==d.bx);await save();render();toast('Pago eliminado')});
 else if(d.bp)payBill(d.bp)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&nOpen){nOpen=false;refreshBell();const b=$('#bell');b&&b.focus()}});
/* ---- Calendario financiero (src/calendar.ts): usa S.movs y S.bills, sin almacenamiento propio ---- */
let calSel='';
const calCtx=()=>{const t=today();if(!calSel||calSel.slice(0,7)!==ym)calSel=t.slice(0,7)===ym?t:ym+'-01';return{S,ym,sel:calSel,fmt,icons:CI,today:t}};
function vCal(){return head('Calendario financiero')+`<div id="calw">${calendarHTML(calCtx(),0)}</div>`}
function refreshCal(dir){const e=$('#calw');if(!e)return render();e.innerHTML=calendarHTML(calCtx(),dir);const i=$('#ym');if(i)i.value=ym}
document.addEventListener('click',e=>{if(!S||view!=='cal')return;const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.cd){calSel=d.cd;refreshCal(0)}
 else if(d.cm!==undefined){const n=+d.cm;if(n===0){const t=today();ym=t.slice(0,7);calSel=t}else{const[y,m]=ym.split('-').map(Number);ym=lym(new Date(y,m-1+n,1))}refreshCal(n)}
 else if(d.cnew)movForm({type:'gasto',date:calSel,pay:'Efectivo',cat:'Alimentación'})});
/* ---- init ---- */
(async()=>{try{db=await idb();S=await dbGet();navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(err){}if(!S){try{S=JSON.parse(localStorage.getItem('aurum'))}catch(e){}}if(!db)setTimeout(()=>toast('IndexedDB no disponible: usando respaldo local. Exporta copias.'),500);if(!S||!Array.isArray(S.movs))S=blank();bc&&(bc.onmessage=async()=>{try{S=await dbGet()||S;if(!D.open)render()}catch(e){}});
 render();if(!S.onboarded){if(document.documentElement.classList.contains('in-landing'))window.addEventListener('aurum:enter',()=>{if(!S.onboarded)welcome()},{once:true});else welcome()}})();
