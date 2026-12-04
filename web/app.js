import { Buffer } from 'buffer'
globalThis.Buffer = Buffer
import { Keypair, contract } from '@stellar/stellar-sdk'
import { FASES, PALOS, VALORES, apostando, descifrar, mensaje, nombreMano, trabajan } from '../compartido/cartas.mjs'

const X = 10_000_000n
const $ = s => document.querySelector(s)
const app = $('#app')
const conf = await (await fetch('/red.json')).json()
const api = async (r, o) => { const x = await fetch('/api/' + r, o); const j = await x.json(); if (!x.ok) throw new Error(j.error || 'el servidor no responde'); return j }
const esc = t => String(t).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const f = n => { const v = Number(n) / 1e7; return v % 1 ? v.toFixed(2) : String(v) }
const APODOS = ['Candil', 'Mecha', 'Quinqué', 'Chispa', 'Brasa', 'Vela', 'Tizón', 'Lumbre', 'Pabilo', 'Destello', 'Fósforo', 'Ascua']
const apodo = d => APODOS[(d.charCodeAt(10) * 31 + d.charCodeAt(20) * 7 + d.charCodeAt(30)) % APODOS.length] + ' ' + d.slice(-2)

// ---- monedero de juego: vive en este navegador, solo testnet ----
let kp, cli, saldo
function llave() {
  const s = localStorage.getItem('farol-llave')
  kp = s ? Keypair.fromSecret(s) : Keypair.random()
  localStorage.setItem('farol-llave', kp.secret())
}
async function verSaldo() {
  const r = await fetch('https://horizon-testnet.stellar.org/accounts/' + kp.publicKey())
  if (r.status === 404) {
    const b = await fetch('https://friendbot.stellar.org?addr=' + kp.publicKey())
    if (!b.ok) throw new Error('friendbot no respondió; recarga en un momento')
    return verSaldo()
  }
  saldo = (await r.json()).balances.find(b => b.asset_type === 'native').balance
  if ($('.saldo')) $('.saldo').textContent = `${Math.floor(saldo)} XLM de prueba`
}
async function conectar() {
  cli = await contract.Client.from({ contractId: conf.contrato, rpcUrl: conf.rpc, networkPassphrase: conf.red, publicKey: kp.publicKey(), ...contract.basicNodeSigner(kp, conf.red) })
}
const ERRORES = { 2: 'Ahora no se puede: hay una mano en curso.', 3: 'La mesa está llena.', 5: 'Ya estás en esta mesa.', 7: 'Hacen falta dos jugadores con fichas.', 8: 'Todavía no es tu turno.', 10: 'Esa subida no vale.' }
async function enviar(metodo, args) {
  try {
    const t = await cli[metodo](args)
    const r = await t.signAndSend()
    const v = r.result
    return v?.unwrap ? v.unwrap() : v
  } catch (e) {
    const c = /Error\(Contract, #(\d+)\)/.exec(e.message)?.[1]
    throw new Error(ERRORES[c] || (c ? `El contrato lo rechazó (error ${c}).` : 'La red no lo aceptó. Inténtalo otra vez.'))
  }
}
let tAviso
function avisar(t) { const a = $('#aviso'); a.textContent = t; a.classList.add('ver'); clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove('ver'), 4200) }

let ocupado = ''
async function hacer(texto, fn) {
  if (ocupado) return
  ocupado = texto
  document.querySelectorAll('button').forEach(b => (b.disabled = true))
  if ($('.estado')) $('.estado').textContent = texto
  else avisar(texto)
  try { await fn() } catch (e) { avisar(e.message) }
  ocupado = ''
  firma = ''
  if (enMesa !== null) await refrescar()
  else document.querySelectorAll('button').forEach(b => (b.disabled = false))
}

// ---- inicio ----
let enMesa = null, firma = '', reloj
function inicio() {
  enMesa = null
  clearTimeout(reloj)
  app.innerHTML = `<main class="inicio"><nav><a class="marca" href="/">Farol</a><span class="saldo"></span></nav>
  <div class="abajo"><div><h1>Nadie ve tus cartas. <em>Ni la casa.</em></h1>
  <p class="sub">Hold'em en Stellar. Tres faroleros barajan a ciegas y cada carta llega con su prueba ZK. Farolea lo que quieras: aquí solo mienten los jugadores.</p>
  <form class="entrar"><input inputmode="numeric" pattern="[0-9]*" placeholder="Número de mesa" aria-label="Número de mesa"><button type="submit">Entrar</button><button type="button" class="lima" id="solo">Jugar contra un bot</button></form>
  <button class="texto" id="crear">Abrir una mesa vacía</button></div>
  <section class="panel mesas"><h2>Mesas abiertas</h2><ul id="lista"><li><small>Buscando…</small></li></ul></section></div></main>`
  $('.entrar').onsubmit = e => { e.preventDefault(); const v = $('.entrar input').value.trim(); if (v) location.hash = v }
  $('#crear').onclick = () => hacer('Abriendo mesa…', async () => { location.hash = await abrir() })
  $('#solo').onclick = () => hacer('Abriendo mesa y llamando al bot…', async () => {
    const id = await abrir()
    await enviar('sentarse', { id, quien: kp.publicKey(), entrada: 1000n * X })
    await api('bot/' + id, { method: 'POST' })
    location.hash = id
  })
  verSaldo().catch(e => avisar(e.message))
  listar()
}
const abrir = () => enviar('crear', { quien: kp.publicKey(), ciega: 10n * X, min: 200n * X, max: 2000n * X, limite: 24 })
async function listar() {
  if (enMesa !== null || !$('#lista')) return
  const ms = await api('mesas').catch(() => null)
  if (!$('#lista')) return
  $('#lista').innerHTML = !ms ? '<li><small>El servidor está apagado.</small></li>'
    : ms.length ? ms.map(m => `<li><button data-id="${m.id}">Mesa ${m.id}<small>${m.sentados}/6, ${m.fase ? 'jugando' : 'libre'}</small></button></li>`).join('')
      : '<li><small>Ninguna todavía. Abre la primera.</small></li>'
  document.querySelectorAll('#lista button').forEach(b => (b.onclick = () => (location.hash = b.dataset.id)))
  reloj = setTimeout(listar, 4000)
}

// ---- mesa ----
let pintadas = { comunes: 0, mias: '' } // para animar solo lo nuevo
let m = null, bitacora = [], guardia = [], misCartas = null, claveCartas = ''
function entrar(id) {
  clearTimeout(reloj)
  enMesa = id; m = null; firma = ''; misCartas = null; claveCartas = ''
  app.innerHTML = `<main class="juego"><nav><a class="marca" href="#">Farol</a><div class="barra"></div></nav><div class="lago"><div class="centro"><div class="estado">Buscando la mesa…</div></div></div><div class="panel mando"></div><dialog aria-label="Pruebas de esta mesa"></dialog></main>`
  ciclo()
}
async function ciclo() { const id = enMesa; await refrescar(); if (enMesa === id && id !== null) reloj = setTimeout(ciclo, 2200) }

async function refrescar() {
  const id = enMesa
  try {
    const [a, b, c] = await Promise.all([cli.ver({ id }), api('bitacora/' + id).catch(() => []), api('faroleros').catch(() => [])])
    if (enMesa !== id) return
    if (a.result.isErr?.()) { $('.estado').textContent = `La mesa ${id} no existe.`; return }
    m = a.result.unwrap()
    bitacora = b; guardia = c
    await destaparMias(id)
    const nueva = JSON.stringify([m, bitacora, guardia, misCartas, ocupado], (_, v) => (typeof v === 'bigint' ? String(v) : v))
    if (nueva !== firma && enMesa === id) { firma = nueva; pintar() }
  } catch (e) { if (enMesa === id && $('.estado') && !m) $('.estado').textContent = 'No se pudo leer la mesa. Reintentando…' }
}

const yo = () => m.jugadores.findIndex(j => j.dir === kp.publicKey())

// Cada farolero entrega solo su máscara; la suma ocurre aquí, en tu navegador.
async function destaparMias(id) {
  const i = yo(), k = `${id}:${m.mano}`
  if (i < 0 || m.fase === 1) { misCartas = null; return }
  if (m.fase < 2 || (claveCartas === k && misCartas)) return
  misCartas = null
  const ts = Date.now()
  const firmaTxt = Buffer.from(kp.sign(Buffer.from(mensaje(id, m.mano, i, ts)))).toString('base64')
  try {
    const ms = await Promise.all(conf.faroleros.map(async u => {
      const r = await fetch(u + '/mascaras', { method: 'POST', body: JSON.stringify({ mesa: id, mano: m.mano, asiento: i, ts, firma: firmaTxt }) })
      if (!r.ok) throw new Error()
      return (await r.json()).masc
    }))
    misCartas = [0, 1].map(c => descifrar(Buffer.from(m.cifras[2 * i + c]).toString('hex'), ms.map(x => x[c])))
    claveCartas = k
  } catch { avisar('Un farolero no responde: aún no puedo abrir tus cartas.') }
}

const carta = (c, nueva) => `<div class="carta ${nueva === true ? 'nueva' : ''} p${Math.floor(c / 13)}"><b>${VALORES[c % 13]}</b><s>${PALOS[Math.floor(c / 13)]}</s></div>`
const DORSO = '<div class="carta dorso"></div>', HUECO = '<div class="carta hueco"></div>'
const QUE = { reparto: 'Reparto', mesa: 'Cartas de mesa', duelo: 'Duelo', reintento: 'Reintento' }

function pintar() {
  const i = yo(), n = m.jugadores.length, mano = m.fase > 0, turno = apostando(m.fase)
  const bote = m.jugadores.reduce((s, j) => s + j.total, 0n)
  $('.juego').classList.toggle('trabaja', trabajan(m.fase))
  $('.barra').innerHTML = `<span class="guardia" title="Faroleros encendidos">${[0, 1, 2].map(k => `<i class="${guardia[k] ? 'si' : ''}"></i>`).join('')}</span><span>Mesa ${enMesa}</span><button class="texto" id="verpruebas">Pruebas (${bitacora.filter(x => x.hash).length})</button>`
  $('#verpruebas').onclick = verPruebas

  // asientos alrededor; el mío siempre abajo
  const angosto = innerWidth < 760
  const sillas = m.jugadores.map((j, p) => {
    const rel = (p - (i < 0 ? 0 : i) + n) % n
    const ang = Math.PI / 2 + (rel / n) * 2 * Math.PI
    const x = 50 + Math.cos(ang) * (angosto ? 33 : 41), y = (angosto ? 52 : 48) + Math.sin(ang) * 39
    const gano = !mano && m.premios[p] > 0n && m.premios.length
    const [a, b] = m.abiertas.length && !mano ? m.abiertas.slice(2 * p, 2 * p + 2) : [99, 99]
    let cartas = ''
    if (a < 52) cartas = carta(a) + carta(b)
    else if (m.fase >= 2 && !j.retirado && p !== i) cartas = DORSO + DORSO
    return `<div class="panel asiento ${turno && m.turno === p ? 'turno' : ''} ${mano && j.retirado ? 'fuera' : ''} ${gano ? 'gano' : ''}" style="left:${x}%;top:${y}%">${cartas ? `<div class="fila">${cartas}</div>` : ''}${mano && m.boton === p && p === i ? '<span class="boton">Botón</span>' : ''}<strong>${p === i ? 'Tú' : esc(apodo(j.dir))}</strong><div class="fichas">${f(j.fichas)} fichas</div><div class="puso">${gano ? `+${f(m.premios[p])}` : mano && j.retirado ? 'Se retiró' : j.ronda > 0n ? `Puso ${f(j.ronda)}` : mano && j.fichas === 0n ? 'Va con todo' : '&nbsp;'}</div></div>`
  }).join('')

  let estado = ocupado
  if (!estado) {
    if (m.fase === 1) estado = 'Los faroleros están barajando a ciegas…'
    else if (m.fase === 9) estado = 'Los faroleros están probando quién gana…'
    else if (trabajan(m.fase)) estado = `${FASES[m.fase]}…`
    else if (turno) estado = m.turno === i ? 'Te toca.' : `Le toca a ${apodo(m.jugadores[m.turno].dir)}.`
    else if (m.premios.length && m.premios.some(x => x > 0n)) {
      estado = m.jugadores.map((j, p) => (m.premios[p] > 0n ? `${p === i ? 'Te llevas' : apodo(j.dir) + ' se lleva'} ${f(m.premios[p])}` : '')).filter(Boolean).join('. ') + '.'
    } else estado = n < 2 ? 'Falta alguien con quien jugar.' : 'Todo listo para repartir.'
  }
  const comunes = m.fase || m.comunes.length ? `<div class="fila">${[0, 1, 2, 3, 4].map(k => (k < m.comunes.length ? carta(m.comunes[k], k >= pintadas.comunes) : HUECO)).join('')}</div>` : ''
  $('.lago').innerHTML = `${sillas}<div class="centro"><div class="bote">${mano ? `${f(bote)} <span>en el bote</span>` : ''}</div>${comunes}<div class="estado">${esc(estado)}</div></div>`
  mandos(i, n, turno)
  pintadas = { comunes: m.comunes.length, mias: misCartas ? claveCartas : '' }
}

function mandos(i, n, turno) {
  const M = $('.mando'), off = ocupado ? 'disabled' : ''
  const j = m.jugadores[i]
  let izq = '', der = ''
  if (!j) {
    izq = '<div><strong>Estás mirando.</strong></div>'
    der = m.fase === 0 ? `<button id="sentar" ${off}>Sentarme con 1000 fichas</button>` : '<span>Podrás sentarte al terminar la mano.</span>'
  } else {
    const todas = misCartas ? [...misCartas, ...m.comunes] : []
    izq = `<div class="mia">${misCartas ? `<div class="fila">${misCartas.map(c => carta(c, pintadas.mias !== claveCartas)).join('')}</div>` : ''}<div><strong>${misCartas ? nombreMano(todas) || 'Tus cartas' : `${f(j.fichas)} fichas`}</strong><small>${misCartas ? 'Descifradas solo en tu navegador' : '1 ficha = 1 XLM de prueba'}</small></div></div>`
    if (m.fase === 0) der = `${n < 6 ? `<button class="vidrio" id="bot" ${off}>Invitar un bot</button>` : ''}<button class="vidrio" id="irme" ${off}>Levantarme</button>${m.jugadores.filter(x => x.fichas > 0n).length > 1 ? `<button class="lima" id="repartir" ${off}>Repartir</button>` : ''}`
    else if (turno && m.turno === i) {
      const falta = m.apuesta - j.ronda, tope = j.ronda + j.fichas, min = m.apuesta + m.subida
      der = `<button class="vidrio" data-j="0" ${off}>Retirarme</button>${falta === 0n ? `<button data-j="1" ${off}>Pasar</button>` : `<button data-j="2" ${off}>Igualar ${f(falta < j.fichas ? falta : j.fichas)}</button>`}`
      if (tope > min) {
        const a = Math.ceil(Number(min) / 1e7), b = Math.floor(Number(tope) / 1e7)
        der += `<span class="subir"><input type="range" aria-label="Subir a" min="${a}" max="${b}" value="${a}"><output>${a}</output><button class="lima" data-j="3" ${off}>Subir</button></span>`
      }
      der += `<button class="vidrio" data-j="4" ${off}>Voy con todo</button>`
    }
  }
  M.innerHTML = izq + `<div class="acciones">${der}</div>`
  const id = enMesa, quien = kp.publicKey()
  const en = (s, fn) => { const e = M.querySelector(s); if (e) e.onclick = fn }
  en('#sentar', () => hacer('Tomando asiento…', () => enviar('sentarse', { id, quien, entrada: 1000n * X })))
  en('#bot', () => hacer('Llamando a un bot…', () => api('bot/' + id, { method: 'POST' })))
  en('#irme', () => hacer('Cobrando tus fichas…', () => enviar('levantarse', { id, quien })))
  en('#repartir', () => hacer('Poniendo las ciegas…', () => enviar('empezar', { id, quien })))
  const rango = M.querySelector('input[type=range]')
  if (rango) rango.oninput = () => (M.querySelector('output').textContent = rango.value)
  M.querySelectorAll('[data-j]').forEach(b => (b.onclick = () => {
    const jugada = Number(b.dataset.j)
    hacer('Firmando tu jugada…', () => enviar('jugar', { id, quien, jugada, monto: jugada === 3 ? BigInt(rango.value) * X : 0n }))
  }))
}

function verPruebas() {
  const d = $('dialog')
  d.innerHTML = `<h2>No nos creas. Verifica.</h2><p>Cada paso de la mano lleva una prueba UltraHonk que el contrato comprueba antes de mover una ficha.</p>
  <ol>${bitacora.map(b => `<li><span>${QUE[b.circuito] || esc(b.circuito)}, mano ${Number(b.mano)}</span>${b.hash ? `<span>${(b.ms / 1000).toFixed(1)} s, <a target="_blank" rel="noopener" href="https://stellar.expert/explorer/testnet/tx/${esc(b.hash)}">ver en Stellar</a></span>` : '<span>se volvió a intentar</span>'}</li>`).join('') || '<li>Todavía no hay pruebas en esta mesa.</li>'}</ol>
  <form method="dialog"><button>Cerrar</button></form>`
  d.showModal()
}

function ruta() { const h = location.hash.slice(1); if (/^\d+$/.test(h)) entrar(Number(h)); else inicio() }
llave()
try {
  await verSaldo()
  await conectar()
  addEventListener('hashchange', ruta)
  ruta()
} catch (e) { app.innerHTML = `<main class="inicio"><nav><a class="marca" href="/">Farol</a></nav><div class="abajo"><h1>La red no contesta. <em>Recarga.</em></h1></div></main>`; console.error(e) }
