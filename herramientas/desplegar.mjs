// Compila y despliega en testnet con cuentas nuevas. Guarda web/public/red.json
import { execFileSync } from 'node:child_process'
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs'
import { Keypair, Asset, contract, rpc as R, Operation, TransactionBuilder, hash } from '@stellar/stellar-sdk'
import { vkHex } from './vk.mjs'

const rpc = 'https://soroban-testnet.stellar.org'
const red = 'Test SDF Network ; September 2015'
const ARCH = '.local/crupier.json'
mkdirSync('.local', { recursive: true })
const kp = existsSync(ARCH) ? Keypair.fromSecret(JSON.parse(readFileSync(ARCH, 'utf8')).secreto) : Keypair.random()
writeFileSync(ARCH, JSON.stringify({ secreto: kp.secret() }), { mode: 0o600 })
await fetch('https://friendbot.stellar.org?addr=' + kp.publicKey())

const destino = process.env.CARGO_TARGET_DIR || 'contrato/target'
execFileSync('stellar', ['contract', 'build', '--manifest-path', 'contrato/Cargo.toml', '--optimize'], { stdio: 'inherit' })
const wasm = readFileSync(`${destino}/wasm32v1-none/release/farol_mesa.wasm`)
const srv = new R.Server(rpc)
const firmante = contract.basicNodeSigner(kp, red)

const wasmHash = hash(wasm)
let tx = new TransactionBuilder(await srv.getAccount(kp.publicKey()), { fee: '10000000', networkPassphrase: red })
  .addOperation(Operation.uploadContractWasm({ wasm })).setTimeout(120).build()
tx = await srv.prepareTransaction(tx)
tx.sign(kp)
const env = await srv.sendTransaction(tx)
const fin = await srv.pollTransaction(env.hash, { attempts: 60 })
if (fin.status !== 'SUCCESS') throw new Error('no se pudo subir el wasm: ' + fin.status)

const opc = { rpcUrl: rpc, networkPassphrase: red, publicKey: kp.publicKey(), ...firmante }
const crear = await contract.Client.deploy(
  { admin: kp.publicKey(), crupier: kp.publicKey(), token: Asset.native().contractId(red) },
  { ...opc, wasmHash, fee: '10000000' })
const { result: c } = await crear.signAndSend()
const contrato = c.options.contractId
console.log('contrato', contrato)
for (const [i, n] of ['reparto', 'mesa', 'duelo'].entries()) {
  const t = await c.poner_llave({ circuito: i, vk: Buffer.from(vkHex(`.local/vk_${n}`), 'hex') })
  await t.signAndSend()
  console.log('llave', n)
}
writeFileSync('web/public/red.json', JSON.stringify({ contrato, rpc, red, faroleros: [7100, 7101, 7102].map(p => `http://127.0.0.1:${p}`) }, null, 2))
