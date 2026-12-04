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
