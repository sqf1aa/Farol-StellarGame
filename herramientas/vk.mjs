// Convierte la llave de co-noir (cabecera 3x32) al formato del contrato (4xu64).
import { readFileSync } from 'node:fs'
export function vkHex(ruta) {
  const b = readFileSync(ruta)
  if (b.length !== 1888) throw new Error('llave inesperada: ' + b.length)
  const log = b.readBigUInt64BE(24), pub = b.readBigUInt64BE(56), off = b.readBigUInt64BE(88)
  const cab = Buffer.alloc(32)
  ;[1n << log, log, pub, off].forEach((x, i) => cab.writeBigUInt64BE(x, i * 8))
  return Buffer.concat([cab, b.subarray(96)]).toString('hex')
}
