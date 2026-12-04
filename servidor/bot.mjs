// Rival automático: unos cuantos "if" y algo de azar. Juega como cualquier
// jugador: pide sus máscaras con firma y solo conoce sus dos cartas.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { RAIZ } from './mpc.mjs'
import { Keypair, enviar, financiar, leerMesa } from './cadena.mjs'
import { apostando, descifrar, mejor, mensaje } from '../compartido/cartas.mjs'

const ARCHIVO = path.join(RAIZ, '.local/bots.json')
const bots = existsSync(ARCHIVO) ? JSON.parse(readFileSync(ARCHIVO, 'utf8')) : []
const llaves = new Map(bots.map(s => Keypair.fromSecret(s)).map(k => [k.publicKey(), k]))
const vistas = new Map()

async function nuevo() {
  const kp = Keypair.random()
  await financiar(kp)
  llaves.set(kp.publicKey(), kp)
  bots.push(kp.secret())
  writeFileSync(ARCHIVO, JSON.stringify(bots), { mode: 0o600 })
  return kp
}

let ocupado = false
export async function invitarBot(id) {
  if (ocupado) throw new Error('ya viene un bot en camino')
  ocupado = true
  try {
    const m = await leerMesa(id)
    if (m.fase !== 0) throw new Error('espera a que termine la mano')
    const dentro = m.jugadores.filter(j => llaves.has(j.dir))
    const libre = [...llaves.values()].find(k => !dentro.some(j => j.dir === k.publicKey()))
    const entrada = (m.min + m.max) / 2n
    try {
      if (!libre) throw 0
      await enviar(libre, 'sentarse', { id, quien: libre.publicKey(), entrada })
      return { bot: libre.publicKey() }
    } catch {
      const kp = await nuevo() // sin bots libres o sin fondos
      await enviar(kp, 'sentarse', { id, quien: kp.publicKey(), entrada })
      return { bot: kp.publicKey() }
    }
  } finally { ocupado = false }
}

async function misCartas(id, m, i, kp, pares) {
  const k = `${id}:${m.mano}:${i}`
  if (!vistas.has(k)) {
    const ts = Date.now()
    const firma = Buffer.from(kp.sign(Buffer.from(mensaje(id, m.mano, i, ts)))).toString('base64')
    const ms = await Promise.all(pares.map(async u => {
      const r = await fetch(u + '/mascaras', { method: 'POST', body: JSON.stringify({ mesa: id, mano: m.mano, asiento: i, ts, firma }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error)
      return j.masc
    }))
    vistas.set(k, [0, 1].map(c => descifrar(m.cifras[2 * i + c], ms.map(x => x[c]))))
  }
  return vistas.get(k)
}

// 0..1, a ojo
function fuerza(cartas, comunes) {
  const [a, b] = cartas.map(c => c % 13).sort((x, y) => y - x)
  if (!comunes.length) return Math.min(1, a === b ? 0.5 + a / 26 : (a + b) / 34 + (a - b < 3 ? 0.08 : 0) + (Math.floor(cartas[0] / 13) === Math.floor(cartas[1] / 13) ? 0.08 : 0))
  const p = mejor([...cartas, ...comunes]), cat = Math.floor(p / 1048576)
  return Math.min(1, [0.15, 0.45, 0.68, 0.8, 0.88, 0.92, 0.97, 1, 1][cat] + (cat < 2 ? (Math.floor(p / 65536) % 16) / 60 : 0))
}

export async function moverBots(id, pares) {
  const m = await leerMesa(id)
  if (!apostando(m.fase)) return
  const i = m.turno, j = m.jugadores[i], kp = llaves.get(j.dir)
  if (!kp) return
  const f = fuerza(await misCartas(id, m, i, kp, pares), m.comunes) + (Math.random() - 0.5) * 0.2
  const falta = m.apuesta - j.ronda
  const bote = m.jugadores.reduce((s, x) => s + x.total, 0n)
  const precio = falta > 0n ? Number(falta) / Number(falta + bote) : 0
  let jugada, monto = 0n
  const farolea = Math.random() < 0.08
  const hasta = m.apuesta + (m.subida > bote / 2n ? m.subida : bote / 2n / 10_000_000n * 10_000_000n)
  if ((f > 0.72 || farolea) && Math.random() < 0.6 && hasta - j.ronda <= j.fichas) { jugada = 3; monto = hasta }
  else if (falta === 0n) jugada = 1
  else if (f > precio + 0.12 || farolea) jugada = 2
  else jugada = 0
  await enviar(kp, 'jugar', { id, quien: j.dir, jugada, monto })
}
