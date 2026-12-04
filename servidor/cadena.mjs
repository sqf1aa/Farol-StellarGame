// Lectura y escritura del contrato en Stellar.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { Keypair, contract } from '@stellar/stellar-sdk'
import { RAIZ } from './mpc.mjs'

export const conf = JSON.parse(readFileSync(path.join(RAIZ, 'web/public/red.json'), 'utf8'))
const clientes = new Map()

export async function cliente(kp) {
  const k = kp ? kp.publicKey() : ''
  if (!clientes.has(k)) {
    clientes.set(k, await contract.Client.from({
      contractId: conf.contrato, rpcUrl: conf.rpc, networkPassphrase: conf.red,
      ...(kp ? { publicKey: k, ...contract.basicNodeSigner(kp, conf.red) } : {}),
    }))
  }
  return clientes.get(k)
}

export async function leerMesa(id) {
  const m = (await (await cliente()).ver({ id })).result.unwrap()
  const hex = b => Buffer.from(b).toString('hex')
  return { ...m, raiz: hex(m.raiz), manos: m.manos.map(hex), cifras: m.cifras.map(hex) }
}

export async function enviar(kp, metodo, args) {
  const tx = await (await cliente(kp))[metodo](args)
  const r = await tx.signAndSend()
  if (r.getTransactionResponse?.status !== 'SUCCESS') throw new Error(metodo + ' falló')
  const v = r.result
  return { hash: r.sendTransactionResponse.hash, valor: v?.unwrap ? v.unwrap() : v }
}

export async function financiar(kp) {
  const r = await fetch('https://friendbot.stellar.org?addr=' + kp.publicKey())
  if (!r.ok && r.status !== 400) throw new Error('friendbot: ' + r.status)
}
export { Keypair }
