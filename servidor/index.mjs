// Coordinador: sirve la web, mira la cadena, llama a los faroleros y envía sus
// pruebas. Nunca ve cartas privadas.
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { RAIZ } from './mpc.mjs'
import { Keypair, cliente, conf, enviar, leerMesa } from './cadena.mjs'
import { apostando, trabajan, descifrar } from '../compartido/cartas.mjs'
import { invitarBot, moverBots } from './bot.mjs'

const CLAVE = process.env.FAROL_CLAVE
const PARES = (process.env.FAROL_PARES || 'http://127.0.0.1:7100,http://127.0.0.1:7101,http://127.0.0.1:7102').split(',')
const crupier = Keypair.fromSecret(JSON.parse(await readFile(path.join(RAIZ, '.local/crupier.json'), 'utf8')).secreto)
const PUERTO = Number(process.env.PORT || 4600)

const mesas = new Map() // id -> último estado leído
const bitacora = new Map() // id -> [{ circuito, ms, hash, bytes }]
const anota = (id, x) => bitacora.set(id, [{ ...x, t: Date.now() }, ...(bitacora.get(id) || [])].slice(0, 20))

async function pedir(i, ruta, cuerpo) {
  const r = await fetch(`${PARES[i]}/${ruta}`, {
    method: 'POST', body: JSON.stringify(cuerpo), headers: { 'content-type': 'application/json', 'x-clave': CLAVE },
  })
  const j = await r.json()
  if (!r.ok) throw new Error(j.error)
  return j
}
const todos = (ruta, cuerpo) => Promise.all([0, 1, 2].map(i => pedir(i, ruta, cuerpo)))

async function atender(id, m) {
  const t0 = Date.now()
  const sesion = randomBytes(12).toString('hex')
  let carta1, carta2
  if (m.fase === 9) {
    const abiertas = await todos('abrir', { mesa: id })
    const carta = (p, k) => (m.jugadores[p] && !m.jugadores[p].retirado
      ? descifrar(m.cifras[2 * p + k], abiertas.map(a => a.masc[p][k])) : 0)
    carta1 = [0, 1, 2, 3, 4, 5].map(p => carta(p, 0))
    carta2 = [0, 1, 2, 3, 4, 5].map(p => carta(p, 1))
  }
  const [{ circuito }] = await todos('preparar', { mesa: id, sesion, carta1, carta2 })
  const [{ prueba, publicos }] = await todos('probar', { mesa: id, sesion })
  const ms = Date.now() - t0
  const buf = h => Buffer.from(h, 'hex')
  const nums = a => a.map(h => Number(BigInt('0x' + h)))
  const p = buf(prueba)
  let r
  if (circuito === 'reparto') {
    r = await enviar(crupier, 'repartir', { id, raiz: buf(publicos[1]), manos: publicos.slice(2, 8).map(buf), cifras: publicos.slice(8, 20).map(buf), prueba: p })
  } else if (circuito === 'mesa') {
    r = await enviar(crupier, 'destapar', { id, cartas: nums(publicos.slice(3, 3 + (m.fase === 3 ? 3 : 1))), prueba: p })
  } else {
    r = await enviar(crupier, 'resolver', { id, c1: carta1, c2: carta2, puntos: nums(publicos.slice(31, 37)), prueba: p })
  }
  anota(id, { circuito, fase: m.fase, mano: m.mano, ms, hash: r.hash, bytes: p.length })
  console.log(`mesa ${id}: ${circuito} probado en ${ms} ms, tx ${r.hash}`)
}

const pausa = new Map() // id -> no reintentar antes de...
async function vuelta() {
  const n = (await (await cliente()).cuantas()).result
  for (let id = Math.max(0, n - 20); id < n; id++) {
    let m = await leerMesa(id)
    mesas.set(id, m)
    if (m.fase === 0) continue
    if ((pausa.get(id) || 0) < Date.now()) {
      try {
        const ledger = (await (await fetch(conf.rpc, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: '{"jsonrpc":"2.0","id":1,"method":"getLatestLedger"}',
        })).json()).result.sequence
        const limite = apostando(m.fase) ? m.limite : m.limite * 5
        if (ledger - m.ledger > limite) await enviar(crupier, 'vencer', { id })
        else if (trabajan(m.fase)) await atender(id, m)
        mesas.set(id, await leerMesa(id))
      } catch (e) {
        console.error(`mesa ${id}:`, e.message)
        anota(id, { circuito: 'reintento', fase: m.fase, mano: m.mano, error: true })
        pausa.set(id, Date.now() + 6000)
      }
    }
  }
}
// Una prueba a la vez: los faroleros comparten puertos.
;(async () => {
  for (;;) {
    try { await vuelta() } catch (e) { console.error('cadena:', e.message) }
    await new Promise(r => setTimeout(r, 1500))
  }
})()
// Los bots van por su lado para no esperar a las pruebas.
;(async () => {
  for (;;) {
    for (const [id, m] of mesas) if (apostando(m.fase)) await moverBots(id, PARES).catch(e => console.error('bot:', e.message))
    await new Promise(r => setTimeout(r, 1500))
  }
})()

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' }
const PUB = path.join(RAIZ, 'web/public')
const json = x => JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? v.toString() : v))

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  try {
    if (url.pathname.startsWith('/api/')) {
      res.setHeader('content-type', 'application/json')
      const [, , que, id] = url.pathname.split('/')
      if (que === 'mesas') {
        return res.end(json([...mesas].map(([id, m]) => ({ id, ciega: m.ciega, fase: m.fase, sentados: m.jugadores.length })).reverse()))
      }
      if (que === 'bitacora') return res.end(json(bitacora.get(Number(id)) || []))
      if (que === 'faroleros') {
        return res.end(json(await Promise.all(PARES.map(u => fetch(u).then(r => r.ok, () => false)))))
      }
      if (que === 'bot' && req.method === 'POST') return res.end(json(await invitarBot(Number(id))))
      res.statusCode = 404
      return res.end('{}')
    }
    const f = path.join(PUB, path.normalize(url.pathname === '/' ? '/index.html' : url.pathname))
    if (!f.startsWith(PUB + path.sep)) throw new Error('no')
    const b = await readFile(f)
    res.setHeader('content-type', TIPOS[path.extname(f)] || 'application/octet-stream')
    res.end(b)
  } catch (e) {
    res.statusCode = url.pathname.startsWith('/api/') ? 400 : 404
    res.end(json({ error: e.message }))
  }
}).listen(PUERTO, '127.0.0.1', () => console.log(`Farol en http://localhost:${PUERTO}`))
