// Juega una mano completa en testnet contra el servidor encendido (npm start).
import { Keypair, enviar, financiar, leerMesa, conf } from '../servidor/cadena.mjs'
import { FASES, apostando, descifrar, mensaje, mejor } from '../compartido/cartas.mjs'
import assert from 'node:assert'

const X = 10_000_000n
const [a, b] = [Keypair.random(), Keypair.random()]
await Promise.all([a, b].map(financiar))
const { valor: id } = await enviar(a, 'crear', { quien: a.publicKey(), ciega: 10n * X, min: 200n * X, max: 2000n * X, limite: 24 })
console.log('mesa', id)
for (const k of [a, b]) await enviar(k, 'sentarse', { id, quien: k.publicKey(), entrada: 1000n * X })
await enviar(a, 'empezar', { id, quien: a.publicKey() })

const pide = async (kp, m, i, firmante = kp) => {
  const ts = Date.now()
  const firma = Buffer.from(firmante.sign(Buffer.from(mensaje(id, m.mano, i, ts)))).toString('base64')
  return Promise.all(conf.faroleros.map(async u => {
    const r = await fetch(u + '/mascaras', { method: 'POST', body: JSON.stringify({ mesa: id, mano: m.mano, asiento: i, ts, firma }) })
    const j = await r.json()
    if (!r.ok) throw new Error(j.error)
    return j.masc
  }))
}
const llave = { [a.publicKey()]: a, [b.publicKey()]: b }
const cartas = []
let antes = -1, t0 = Date.now()
for (;;) {
  const m = await leerMesa(id)
  if (m.fase !== antes) { console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s`, FASES[m.fase], m.comunes.join(',')); antes = m.fase }
  if (m.fase === 0) {
    console.log('abiertas', m.abiertas.join(','), 'premios', m.premios.join(','))
    assert.deepEqual(m.abiertas.slice(0, 4), cartas.flat(), 'las cartas del duelo son las que vio cada jugador')
    assert.equal(new Set([...m.abiertas.slice(0, 4), ...m.comunes]).size, 9, 'sin cartas repetidas')
    const p = cartas.map(c => mejor([...c, ...m.comunes]))
    const g = p[0] === p[1] ? [0, 1] : [p[0] > p[1] ? 0 : 1]
    assert.deepEqual([0, 1].filter(i => m.premios[i] > 0n), g, 'gana la mejor mano')
    break
  }
  if (apostando(m.fase)) {
    if (!cartas.length) {
      for (let i = 0; i < 2; i++) {
        const ms = await pide(llave[m.jugadores[i].dir], m, i)
        cartas.push([0, 1].map(k => descifrar(m.cifras[2 * i + k], ms.map(x => x[k]))))
      }
      console.log('manos', cartas)
      await assert.rejects(pide(a, m, 1, a), /firma/, 'nadie puede pedir cartas ajenas')
    }
    const j = m.jugadores[m.turno]
    await enviar(llave[j.dir], 'jugar', { id, quien: j.dir, jugada: j.ronda < m.apuesta ? 2 : 1, monto: 0n })
  } else await new Promise(r => setTimeout(r, 2000))
}
for (const k of [a, b]) await enviar(k, 'levantarse', { id, quien: k.publicKey() })
console.log('todo bien')
