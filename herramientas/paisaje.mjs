// Dibuja el fondo (lago al atardecer con faroles) en web/public/hero/hero.svg
import { writeFileSync } from 'node:fs'
let s = 11
const r = (a = 1, b) => { s = (s * 16807) % 2147483647; const x = s / 2147483647; return b === undefined ? x * a : a + x * (b - a) }
const f = x => x.toFixed(1)
const W = 1920, H = 1080, AGUA = 720

function cordillera(base, alto, paso, rug) {
  const p = []
  let x = -60, y = base
  while (x < W + 120) { p.push([x, y]); x += r(paso * 0.5, paso * 1.3); y = base - r(alto * 0.15, alto) * (p.length % 2 ? 1 : rug) }
  return p
}
const poli = (p, fondo) => `M${p[0][0]} ${fondo}` + p.map(([x, y]) => `L${f(x)} ${f(y)}`).join('') + `L${W + 150} ${fondo}Z`

function nube(x, y, e, op) {
  let o = ''
  const n = 11
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), alto = Math.sin(t * Math.PI)
    o += `<circle cx="${f(x + (t - 0.5) * 330 * e)}" cy="${f(y - alto * r(20, 70) * e)}" r="${f((26 + alto * r(28, 52)) * e)}"/>`
  }
  return `<g opacity="${op}"><g fill="#f39ab0" transform="translate(0 ${f(16 * e)})">${o}</g><g fill="#ffd9c4">${o}</g><g fill="#fff3e2" transform="translate(${f(8 * e)} ${f(-14 * e)}) translate(${f(x * 0.12)} ${f(y * 0.12)}) scale(.88)">${o}</g></g>`
}

function monte(cx, pico, ancho, color, sombra, nieve) {
  const b = AGUA + 10, izq = cx - ancho, der = cx + ancho * 1.1
  const lado = (x0, n) => { const p = []; for (let i = 1; i < n; i++) { const t = i / n; p.push([cx + (x0 - cx) * t + r(-18, 18), pico + (b - pico) * t ** 0.9 + r(-14, 10)]) } return p }
  const L = lado(izq, 9), R = lado(der, 9), C = []
  for (let i = 1; i < 9; i++) C.push([cx + r(-20, 46) + i * 6, pico + (b - pico) * (i / 9)])
  const pt = a => a.map(([x, y]) => `${f(x)},${f(y)}`).join(' ')
  let g = `<polygon fill="${color}" points="${cx},${pico} ${pt(R)} ${f(der)},${b} ${f(izq)},${b} ${pt([...L].reverse())}"/>`
  g += `<polygon fill="${sombra}" points="${cx},${pico} ${pt(R)} ${f(der)},${b} ${f(cx + 60)},${b} ${pt([...C].reverse())}"/>`
  const zig = []
  for (let i = 0; i <= 10; i++) zig.push([L[3][0] + (R[3][0] - L[3][0]) * (i / 10), pico + (b - pico) * (0.24 + (i % 2 ? 0.1 + r(0.08) : -0.03 + r(0.03)))])
  g += `<polygon fill="${nieve}" points="${cx},${pico} ${pt(R.slice(0, 2))} ${pt([...zig].reverse().slice(3, 8))} ${pt(L.slice(0, 2).reverse())}"/>`
  g += `<polygon fill="${sombra}" opacity=".38" points="${cx},${pico} ${pt(R.slice(0, 2))} ${pt([...zig].reverse().slice(3, 5))} ${pt(C.slice(0, 2).reverse())}"/>`
  return g
}

function farol(x, y, e, alfa = 1) {
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${e.toFixed(2)})" opacity="${alfa}"><circle r="62" fill="url(#luz)"/><path d="M-17-24Q0-34 17-24L22 14Q0 24-22 14Z" fill="url(#papel)"/><path d="M-9-27L-12 18M9-27L12 18M-21-4Q0 4 21-4" stroke="#c8453b" stroke-opacity=".35" stroke-width="1.4" fill="none"/><ellipse cy="15" rx="20" ry="4" fill="#7d2940"/><ellipse cy="13" rx="9" ry="3.5" fill="#fff6c9"/></g>`
}

let estrellas = ''
for (let i = 0; i < 110; i++) estrellas += `<circle cx="${f(r(W))}" cy="${f(r(300))}" r="${f(r(0.5, 1.7))}" opacity="${f(r(0.2, 0.9))}"/>`
let faroles = ''
const puestos = []
for (let i = 0; i < 400 && puestos.length < 22; i++) {
  const x = r(40, W - 40), t = r(), y = 60 + t * 560
  const e = 0.35 + (1 - Math.abs(t - 0.35)) * r(0.2, 0.9)
  if (puestos.every(([a, b]) => Math.hypot(a - x, b - y) > 130)) { puestos.push([x, y]); faroles += farol(x, y, e, 0.95) }
}
let enAgua = ''
for (let i = 0; i < 15; i++) {
  const t = (i + 0.5) / 15, y = AGUA + 26 + t * t * 300, x = r(60, W - 60), e = 0.22 + t * 0.85
  enAgua += `<ellipse cx="${f(x)}" cy="${f(y + 62 * e)}" rx="${f(13 * e)}" ry="${f(58 * e)}" fill="#ffc46b" opacity=".28"/>` + farol(x, y, e)
}
let brillos = ''
for (let i = 0; i < 130; i++) { const t = r(), y = AGUA + 6 + t * 350, w = 20 + t * r(40, 190); brillos += `<rect x="${f(r(W))}" y="${f(y)}" width="${f(w)}" height="${f(1 + t * 2.4)}" rx="2" fill="${r() > 0.45 ? '#ffcf9e' : '#8f7ad0'}" opacity="${f(r(0.12, 0.42))}"/>` }
let pinos = ''
const pino = (x, y, h) => { let d = ''; for (let i = 0; i < 6; i++) { const t = i / 6, w = h * (0.07 + t * 0.2); d += `M${f(x)} ${f(y - h + t * h * 0.82)}L${f(x + w)} ${f(y - h + t * h * 0.82 + h * 0.26)}L${f(x - w)} ${f(y - h + t * h * 0.82 + h * 0.26)}Z` } return d }
for (let i = 0; i < 30; i++) { pinos += pino(r(-20, 470), 1070 + r(50), r(90, 300) * (1 - i / 80)); pinos += pino(W - r(-20, 430), 1070 + r(50), r(100, 330) * (1 - i / 80)) }

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><defs>
<linearGradient id="cielo" x2="0" y2="1"><stop stop-color="#2a2a78"/><stop offset=".3" stop-color="#6a4fb0"/><stop offset=".52" stop-color="#d8709f"/><stop offset=".68" stop-color="#ffab83"/></linearGradient>
<linearGradient id="agua" x2="0" y2="1"><stop stop-color="#f39a8c"/><stop offset=".16" stop-color="#b06aa6"/><stop offset=".5" stop-color="#4a3f93"/><stop offset="1" stop-color="#161a48"/></linearGradient>
<radialGradient id="luz"><stop stop-color="#ffe08a" stop-opacity=".75"/><stop offset=".4" stop-color="#ffad5c" stop-opacity=".28"/><stop offset="1" stop-color="#ff9a4d" stop-opacity="0"/></radialGradient>
<radialGradient id="papel" cy=".8"><stop stop-color="#fff6c4"/><stop offset=".5" stop-color="#ffb956"/><stop offset="1" stop-color="#f0663f"/></radialGradient>
<radialGradient id="sol"><stop stop-color="#fff1cf"/><stop offset=".22" stop-color="#ffd9a0" stop-opacity=".85"/><stop offset="1" stop-color="#ffab83" stop-opacity="0"/></radialGradient></defs>
<rect width="${W}" height="${H}" fill="url(#cielo)"/><g fill="#fff">${estrellas}</g><circle cx="690" cy="640" r="420" fill="url(#sol)"/>
${nube(1500, 330, 1.25, 0.9)}${nube(250, 400, 1.15, 0.85)}${nube(980, 250, 0.55, 0.7)}${nube(1830, 500, 0.9, 0.85)}${nube(640, 480, 0.6, 0.8)}
<path d="${poli(cordillera(650, 120, 110, 0.35), AGUA + 10)}" fill="#a873b8"/>
${monte(1340, 235, 520, '#8a69bd', '#54469a', '#ffe9dc')}${monte(850, 455, 300, '#8461b0', '#56479b', '#ffdfd2')}${monte(260, 430, 340, '#7558ab', '#473d8e', '#ffdcd0')}
<path d="${poli(cordillera(690, 70, 90, 0.4), AGUA + 12)}" fill="#3c3682"/>
<rect y="${AGUA}" width="${W}" height="${H - AGUA}" fill="url(#agua)"/><ellipse cx="690" cy="${AGUA + 20}" rx="330" ry="60" fill="url(#sol)" opacity=".8"/>${brillos}
${faroles}${enAgua}<path d="${pinos}" fill="#15133f"/></svg>`
writeFileSync('web/public/hero/hero.svg', svg)
console.log(svg.length)
