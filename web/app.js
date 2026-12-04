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
