# Farol 🏮

Hold'em en Stellar con cartas ocultas. Nadie ve tus cartas, ni la casa: tres *faroleros* barajan
a ciegas con MPC y cada paso lleva una prueba ZK que el contrato verifica.

De 2 a 6 jugadores, o contra un bot. Funciona en **testnet** (1 ficha = 1 XLM de prueba).

## Cómo funciona

```
navegador ──firma jugadas──► contrato (Soroban): apuestas, bote y verificación UltraHonk
    │                            ▲
    │ pide sus 3 máscaras        │ pruebas
    ▼                            │
farolero 0 ◄─MPC─► 1 ◄─MPC─► 2 ──┴── coordinador (Node)
```

1. Cada farolero aporta una permutación, sales y máscaras secretas. El mazo es la composición de las tres.
2. **reparto**: prueba que el mazo tiene 52 cartas distintas y publica su raíz Merkle, las manos
   selladas y las cartas cifradas (`carta + m0 + m1 + m2`).
3. Cada jugador pide a los faroleros *sus* máscaras, con firma, y descifra en su navegador.
4. **mesa**: prueba que flop, turn y river salen de ese mismo mazo, en orden.
5. **duelo**: los faroleros sueltan las máscaras de quienes siguen vivos; la prueba confirma las
   cartas y calcula los puntajes. El contrato paga (empates y botes laterales incluidos).

El contrato arma las entradas públicas con su propio estado, así una prueba de otra mano no sirve.
Cada farolero consulta la cadena antes de ayudar: no destapa nada que el contrato no pida.

## Carpetas

| Carpeta | Qué hay |
|---|---|
| `circuitos/` | Noir: `comun`, `reparto`, `mesa`, `duelo` |
| `contrato/mesa` | El único contrato |
| `contrato/verificador` | Verificador UltraHonk (terceros, MIT) |
| `servidor/` | Faroleros, coordinador y bot (Node sin frameworks) |
| `web/` | Interfaz (JS y CSS, sin frameworks) |
| `herramientas/` | Instalar, desplegar, probar |

## Correrlo

```bash
npm run preparar      # una vez: herramientas, circuitos y llaves
npm run desplegar     # contrato propio en testnet
npm start             # http://localhost:4600
```

`npm test` corre circuitos y contrato. `npm run prueba:mano` juega una mano en testnet con el servidor encendido.

Tiempos medidos (M4 Pro, 3 faroleros en la misma máquina): reparto ≈4 s, mesa ≈3.6 s, duelo ≈10 s,
más 5 s por ledger. Verificar gasta unos 280 M de instrucciones (límite de la red: 400 M).

## Límites

- `npm start` corre los tres faroleros en **una sola máquina**: quien la controla podría ver las
  cartas. La privacidad real pide tres operadores distintos. REP3 supone que no se alíen y que
  sigan el protocolo.
- La red entre faroleros de este co-noir es TCP **sin cifrar**: entre máquinas va por VPN.
- Si un farolero se reinicia a media mano, pierde su parte; al vencer el plazo el contrato devuelve lo apostado.
- La cuenta del crupier envía las pruebas: no puede falsear cartas, pero sí dejar de responder.
- El monedero vive en el navegador (`localStorage`). Solo para testnet. Sin auditar.

## Créditos

Inspirado en [stellar-poker-cosnarks](https://github.com/catmcgee/stellar-poker-cosnarks), de Cat McGee:
de ahí viene el diseño ZK + MPC (tres circuitos sobre un mazo formado por tres permutaciones). Ese
repositorio no declara licencia; los circuitos, el contrato, el servidor y la interfaz de Farol se
escribieron de nuevo.

`contrato/verificador` es [rs-soroban-ultrahonk](https://github.com/yugocabrio/rs-soroban-ultrahonk) (MIT, ver su
`LICENSE`), tomado de la copia adaptada a co-noir que trae ese repositorio y modificado para leer pruebas sin relleno.
Pruebas con [co-noir](https://github.com/TaceoLabs/co-snarks), de TACEO.
