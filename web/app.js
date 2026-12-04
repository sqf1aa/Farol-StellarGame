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
