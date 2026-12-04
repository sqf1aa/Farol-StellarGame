// Regenera las pruebas de ejemplo que usa `cargo test`, corriendo los 3 faroleros.
import { randomInt, randomBytes } from 'node:crypto'
import { writeFileSync, mkdirSync } from 'node:fs'
import { partir, probar, carpeta, borrar } from '../servidor/mpc.mjs'
import { vkHex } from './vk.mjs'
const campo = () => '0x' + randomBytes(31).toString('hex')
const perm = () => { const a = [...Array(52).keys()]; for (let i = 51; i; i--) { const j = randomInt(i + 1);[a[i], a[j]] = [a[j], a[i]] } return a }
const ap = [0, 1, 2].map(() => ({ o: perm(), s: Array.from({ length: 52 }, campo), m: Array.from({ length: 12 }, campo) }))
const mazo = i => ap[0].o[ap[1].o[ap[2].o[i]]]
async function correr(c, pub) {
  const t = Date.now(), ds = await Promise.all([0, 1, 2].map(carpeta))
  const ps = await Promise.all(ap.map((a, i) => partir(c, { [`orden${i}`]: a.o, [`sales${i}`]: a.s, ...(c === 'reparto' ? { [`masc${i}`]: a.m } : {}), ...(i === 0 ? pub : {}) }, ds[i])))
  const [r] = await Promise.all([0, 1, 2].map(i => probar(c, i, ps.map(p => p[i]), ds[i])))
  await Promise.all(ds.map(borrar))
  const d = `contrato/mesa/muestras/${c}`
  mkdirSync('contrato/mesa/muestras', { recursive: true })
  writeFileSync(d + '.vk', vkHex(`.local/vk_${c}`)); writeFileSync(d + '.prueba', r.prueba); writeFileSync(d + '.publicos', r.publicos.join(''))
  console.log(c, Date.now() - t, 'ms')
  return r.publicos
}
const n = 2
const d = await correr('reparto', { jugadores: n })
const raiz = '0x' + d[1], manos = d.slice(2, 8).map(x => '0x' + x)
await correr('mesa', { raiz, desde: 2 * n, cuantas: 3 })
await correr('duelo', { jugadores: n, vivos: [1, 1, 0, 0, 0, 0], manos, raiz, comunes: [4, 5, 6, 7, 8].map(mazo), carta1: [mazo(0), mazo(2), 0, 0, 0, 0], carta2: [mazo(1), mazo(3), 0, 0, 0, 0] })
