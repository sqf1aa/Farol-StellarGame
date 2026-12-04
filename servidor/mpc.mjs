// Envoltura de co-noir. Cada farolero corre esto con su propio id.
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, writeFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BIN = path.join(RAIZ, '.local/bin/co-noir')
const circuito = c => path.join(RAIZ, `circuitos/${c}/target/${c}.json`)

function conoir(args) {
  return new Promise((ok, mal) =>
    execFile(BIN, args, { cwd: RAIZ, maxBuffer: 1 << 26, timeout: 240_000 }, (e, so, se) =>
      e ? mal(new Error(`co-noir ${args[0]}: ${(se + so).slice(-600) || e.message}`)) : ok(so)))
}

export async function carpeta() {
  return mkdtemp(path.join(tmpdir(), 'farol-'))
}
export const borrar = d => rm(d, { recursive: true, force: true })

const toml = o => Object.entries(o).map(([k, v]) => `${k} = ${JSON.stringify(v)}`).join('\n') + '\n'

// Parte la entrada propia en tres pedazos: ninguno por sí solo dice nada.
export async function partir(c, entrada, dir) {
  const ent = path.join(dir, 'mio.toml')
  await writeFile(ent, toml(entrada), { mode: 0o600 })
  await conoir(['split-input', '--circuit', circuito(c), '--input', ent, '--protocol', 'REP3', '--out-dir', dir])
  const fs = (await readdir(dir)).filter(f => f.startsWith('mio.toml')  && f.endsWith('.shared')).sort()
  if (fs.length !== 3) throw new Error('split-input no dio 3 pedazos')
  return Promise.all(fs.map(async f => (await readFile(path.join(dir, f))).toString('base64')))
}

// Junta los pedazos recibidos y genera la prueba en conjunto con los otros dos.
export async function probar(c, id, pedazos, dir) {
  const red = `.local/certs/red${id}.toml`
  const f = n => path.join(dir, n)
  const entradas = []
  for (let i = 0; i < 3; i++) {
    await writeFile(f(`de${i}`), Buffer.from(pedazos[i], 'base64'), { mode: 0o600 })
    entradas.push('--inputs', f(`de${i}`))
  }
  const base = ['--circuit', circuito(c), '--protocol', 'REP3']
  await conoir(['merge-input-shares', ...base, ...entradas, '--out', f('todo')])
  await conoir(['generate-witness', ...base, '--input', f('todo'), '--config', red, '--out', f('testigo')])
  await conoir(['build-and-generate-proof', ...base, '--witness', f('testigo'), '--config', red,
    '--crs', '.local/crs/bn254_g1.dat', '--hasher', 'keccak', '--vk', `.local/vk_${c}`,
    '--out', f('prueba'), '--public-input', f('publicos')])
  const prueba = (await readFile(f('prueba'))).toString('hex')
  const publicos = (await readFile(f('publicos'))).toString('hex').match(/.{64}/g)
  return { prueba, publicos }
}

export const hex32 = x => BigInt(x).toString(16).padStart(64, '0')
