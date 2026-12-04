// Lo usan el navegador, el bot y el servidor.
export const P = 21888242871839275222246405745257275088548364400416034343698204186575808495617n
export const FASES = ['Espera', 'Barajando', 'Preflop', 'Abriendo flop', 'Flop', 'Abriendo turn', 'Turn', 'Abriendo river', 'River', 'Duelo']
export const VALORES = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']
export const PALOS = ['♣', '♦', '♥', '♠']
export const apostando = f => f === 2 || f === 4 || f === 6 || f === 8
export const trabajan = f => f === 1 || f === 3 || f === 5 || f === 7 || f === 9
export const mensaje = (mesa, mano, asiento, ts) => `farol:${mesa}:${mano}:${asiento}:${ts}`

// carta = cifra - mascara0 - mascara1 - mascara2 (mod P)
export function descifrar(cifra, mascaras) {
  let x = BigInt('0x' + cifra)
  for (const m of mascaras) x -= BigInt(m)
  x = ((x % P) + P) % P
  if (x > 51n) throw new Error('las mascaras no corresponden')
  return Number(x)
}

// Mismo puntaje que circuitos/comun
export function puntaje5(mano) {
  const v = mano.map(c => c % 13), palo = mano.map(c => Math.floor(c / 13))
  const color = palo.every(x => x === palo[0])
  let iguales = 0
  const clave = v.map(x => { const r = v.filter(y => y === x).length; iguales += r; return r * 16 + x })
  clave.sort((a, b) => b - a)
  let o = clave.map(x => x % 16)
  const seguida = iguales === 5 && o[0] === o[4] + 4
  const rueda = iguales === 5 && o[0] === 12 && o[1] === 3
  let cat = { 5: 0, 7: 1, 9: 2, 11: 3, 13: 6, 17: 7 }[iguales]
  if (seguida || rueda) cat = 4
  if (color) cat = seguida || rueda ? 8 : 5
  if (rueda) o = [3, 2, 1, 0, 0]
  return o.reduce((p, x) => p * 16 + x, cat)
}
export function mejor(cartas) {
  let m = 0
  const elegir = (desde, acc) => {
    if (acc.length === 5) { m = Math.max(m, puntaje5(acc)); return }
    for (let i = desde; i < cartas.length; i++) elegir(i + 1, [...acc, cartas[i]])
  }
  elegir(0, [])
  return m
}
export const NOMBRES = ['Carta alta', 'Par', 'Doble par', 'Trío', 'Escalera', 'Color', 'Full', 'Póker', 'Escalera de color']
export const nombreMano = cartas => cartas.length < 5 ? '' : NOMBRES[Math.floor(mejor(cartas) / 1048576)]
