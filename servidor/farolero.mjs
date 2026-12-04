// Un farolero: guarda su parte secreta de la mezcla y SOLO ayuda a probar lo
// que la cadena pide en ese momento. Uso: node farolero.mjs <0|1|2>
import http from 'node:http'
import { randomInt, randomBytes, timingSafeEqual } from 'node:crypto'
import { Keypair, leerMesa } from './cadena.mjs'
import { partir, probar, carpeta, borrar } from './mpc.mjs'
import { mensaje } from '../compartido/cartas.mjs'

const id = Number(process.argv[2])
const CLAVE = Buffer.from(process.env.FAROL_CLAVE || '')
const PARES = (process.env.FAROL_PARES || 'http://127.0.0.1:7100,http://127.0.0.1:7101,http://127.0.0.1:7102').split(',')
if (![0, 1, 2].includes(id) || CLAVE.length < 32) throw new Error('falta id o FAROL_CLAVE')

const aportes = new Map() // mesa -> { mano, orden, sales, masc }
const sesiones = new Map() // sesion -> [pedazo0, pedazo1, pedazo2]
const campo = () => '0x' + randomBytes(31).toString('hex')

function nuevoAporte(mano) {
  const orden = [...Array(52).keys()]
  for (let i = 51; i > 0; i--) { const j = randomInt(i + 1);[orden[i], orden[j]] = [orden[j], orden[i]] }
  return { mano, orden, sales: Array.from({ length: 52 }, campo), masc: Array.from({ length: 12 }, campo) }
}

const relleno = (a, n, x = 0) => [...a, ...Array(n - a.length).fill(x)]
const vivos = m => relleno(m.jugadores.map(j => (j.retirado ? 0 : 1)), 6)

// Las entradas públicas salen de la cadena, no de quien pregunta.
function entrada(c, m, ap, carta1, carta2) {
  const n = m.jugadores.length
  const e = { [`orden${id}`]: ap.orden, [`sales${id}`]: ap.sales }
  const x = h => '0x' + h
  if (c === 'reparto') e[`masc${id}`] = ap.masc
  if (id !== 0) return e
  if (c === 'reparto') return { ...e, jugadores: n }
  if (c === 'mesa') return { ...e, raiz: x(m.raiz), desde: 2 * n + m.comunes.length, cuantas: m.fase === 3 ? 3 : 1 }
  return { ...e, jugadores: n, vivos: vivos(m), manos: m.manos.map(x), raiz: x(m.raiz), comunes: m.comunes, carta1, carta2 }
}

const circuitoDe = f => (f === 1 ? 'reparto' : f === 9 ? 'duelo' : [3, 5, 7].includes(f) ? 'mesa' : null)

function aporteDe(mesa, m, crear) {
  let ap = aportes.get(mesa)
  if (crear && (!ap || ap.mano !== m.mano)) aportes.set(mesa, (ap = nuevoAporte(m.mano)))
  if (!ap || ap.mano !== m.mano) throw new Error('no tengo el aporte de esta mano')
  return ap
}

const rutas = {
  // El coordinador avisa que hay trabajo: parto mi entrada y la envío a mis pares.
  async preparar({ mesa, sesion, carta1, carta2 }) {
    const m = await leerMesa(mesa)
    const c = circuitoDe(m.fase)
    if (!c) throw new Error('la cadena no pide nada')
    const ap = aporteDe(mesa, m, c === 'reparto')
    const dir = await carpeta()
    try {
      const ps = await partir(c, entrada(c, m, ap, carta1, carta2), dir)
      await Promise.all(PARES.map((u, i) => pedir(u + '/pedazo', { sesion, de: id, pedazo: ps[i] })))
    } finally { await borrar(dir) }
    return { circuito: c }
  },
  async pedazo({ sesion, de, pedazo }) {
    if (!sesiones.has(sesion)) {
      sesiones.set(sesion, [])
      setTimeout(() => sesiones.delete(sesion), 300_000).unref()
    }
    sesiones.get(sesion)[de] = pedazo
    return {}
  },
  async probar({ mesa, sesion }) {
    const c = circuitoDe((await leerMesa(mesa)).fase)
    const ps = sesiones.get(sesion)
    if (!c || !ps || ps.filter(Boolean).length !== 3) throw new Error('sesión incompleta')
    const dir = await carpeta()
    try { return await probar(c, id, ps, dir) } finally { sesiones.delete(sesion); await borrar(dir) }
  },
  // En el duelo se sueltan las máscaras de los vivos, y solo esas.
  async abrir({ mesa }) {
    const m = await leerMesa(mesa)
    if (m.fase !== 9) throw new Error('no hay duelo')
    const ap = aporteDe(mesa, m, false)
    return { masc: m.jugadores.map((j, i) => (j.retirado ? null : ap.masc.slice(2 * i, 2 * i + 2))) }
  },
}

// Única ruta abierta: un jugador pide, con su firma, las máscaras de SUS cartas.
async function mascaras({ mesa, mano, asiento, ts, firma }) {
  if (Math.abs(Date.now() - ts) > 120_000) throw new Error('firma vencida')
  const m = await leerMesa(mesa)
  if (m.fase < 2 || m.mano !== mano) throw new Error('mano no disponible')
  const j = m.jugadores[asiento]
  const texto = Buffer.from(mensaje(mesa, mano, asiento, ts))
  if (!j || !Keypair.fromPublicKey(j.dir).verify(texto, Buffer.from(String(firma), 'base64'))) throw new Error('firma inválida')
  return { masc: aporteDe(mesa, m, false).masc.slice(2 * asiento, 2 * asiento + 2) }
}

async function pedir(url, cuerpo) {
  const r = await fetch(url, {
    method: 'POST', body: JSON.stringify(cuerpo),
    headers: { 'content-type': 'application/json', 'x-clave': CLAVE.toString() },
  })
  if (!r.ok) throw new Error(`${url}: ${await r.text()}`)
  return r.json()
}

http.createServer(async (req, res) => {
  res.setHeader('access-control-allow-origin', '*')
  res.setHeader('access-control-allow-headers', 'content-type')
  if (req.method === 'OPTIONS') return res.end()
  try {
    if (req.method === 'GET') return res.end('{"ok":true}')
    const nombre = req.url.slice(1)
    let f = nombre === 'mascaras' ? mascaras : null
    if (!f && Object.hasOwn(rutas, nombre)) {
      const k = Buffer.from(String(req.headers['x-clave'] || ''))
      if (k.length !== CLAVE.length || !timingSafeEqual(k, CLAVE)) { res.statusCode = 401; return res.end('no') }
      f = rutas[nombre]
    }
    if (!f) { res.statusCode = 404; return res.end('?') }
    let cuerpo = ''
    for await (const t of req) { cuerpo += t; if (cuerpo.length > 4e6) throw new Error('muy grande') }
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify(await f(JSON.parse(cuerpo))))
  } catch (e) {
    res.statusCode = 400
    res.end(JSON.stringify({ error: e.message }))
  }
}).listen(7100 + id, '127.0.0.1', () => console.log(`farolero ${id} en :${7100 + id}`))
