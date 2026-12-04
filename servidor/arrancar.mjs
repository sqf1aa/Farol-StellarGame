// Levanta los tres faroleros y el coordinador en esta máquina.
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { RAIZ } from './mpc.mjs'

const env = { ...process.env, FAROL_CLAVE: randomBytes(32).toString('hex') }
const hijos = [['farolero.mjs', '0'], ['farolero.mjs', '1'], ['farolero.mjs', '2'], ['index.mjs']]
  .map(([f, ...a]) => spawn(process.execPath, [path.join(RAIZ, 'servidor', f), ...a], { env, stdio: 'inherit' }))
const fin = () => { hijos.forEach(h => h.kill()); process.exit() }
process.on('SIGINT', fin)
process.on('SIGTERM', fin)
hijos.forEach(h => h.on('exit', fin))
