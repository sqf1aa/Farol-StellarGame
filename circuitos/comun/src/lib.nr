// Todo lo que comparten los tres circuitos: mezcla, compromisos, Merkle y manos.
// Carta = palo * 13 + valor  (valor 0 = "2" ... 12 = "A")
pub global CARTAS: u32 = 52;
pub global ASIENTOS: u32 = 6;

pub fn h2(a: Field, b: Field) -> Field {
    std::hash::poseidon2_permutation([a, b, 0, 0], 4)[0]
}

// ---------- mezcla ----------

// El aporte secreto de un farolero.
pub struct Aporte {
    pub orden: [u32; 52],
    pub sales: [Field; 52],
}

// Comprueba que el mazo tenga las 52 cartas, una vez cada una: los polinomios
// prod(x + mazo[i]) y prod(x + i) deben coincidir. El punto x sale de la raiz,
// que ya compromete el mazo, asi nadie puede elegirlo a su gusto.
// Si la composicion es biyectiva, cada permutacion aportada tambien lo es.
pub fn mazo_completo(mazo: [Field; 52], raiz: Field) {
    let x = h2(raiz, 52);
    let mut a: Field = 1;
    let mut b: Field = 1;
    for i in 0..52 {
        a = a * (x + mazo[i]);
        b = b * (x + i as Field);
    }
    assert(a == b, "mazo invalido");
}

// Mazo final = composicion de las tres permutaciones. Sal final = suma de sales.
// Con que un solo farolero sea honesto, el orden es aleatorio.
pub fn mezclar(a: Aporte, b: Aporte, c: Aporte) -> ([Field; 52], [Field; 52]) {
    let mut m1: [Field; 52] = [0; 52];
    let mut m2: [Field; 52] = [0; 52];
    let mut sales: [Field; 52] = [0; 52];
    for i in 0..52 {
        m1[i] = a.orden[b.orden[i]] as Field;
    }
    for i in 0..52 {
        m2[i] = m1[c.orden[i]];
        sales[i] = a.sales[i] + b.sales[i] + c.sales[i];
    }
    (m2, sales)
}

// ---------- compromisos ----------

// Sella cada carta y devuelve (sellos, raiz Merkle de 64 hojas).
pub fn sellar(mazo: [Field; 52], sales: [Field; 52]) -> ([Field; 52], Field) {
    let mut sellos: [Field; 52] = [0; 52];
    let mut nivel: [Field; 64] = [0; 64];
    for i in 0..52 {
        sellos[i] = h2(mazo[i], sales[i]);
        nivel[i] = sellos[i];
    }
    let mut n: u32 = 32;
    for _ in 0..6 {
        let mut sig: [Field; 64] = [0; 64];
        for i in 0..32 {
            if i < n {
                sig[i] = h2(nivel[2 * i], nivel[2 * i + 1]);
            }
        }
        nivel = sig;
        n = n / 2;
    }
    (sellos, nivel[0])
}

// ---------- manos ----------

// Mejor puntaje de 5 entre 7 cartas. Mayor = mejor.
pub fn puntaje7(c: [u32; 7]) -> u32 {
    let mut mejor: u32 = 0;
    for x in 0..7 {
        for y in (x + 1)..7 {
            let mut mano: [u32; 5] = [0; 5];
            let mut k: u32 = 0;
            for i in 0..7 {
                if (i != x) & (i != y) {
                    mano[k] = c[i];
                    k += 1;
                }
            }
            let p = puntaje5(mano);
            if p > mejor {
                mejor = p;
            }
        }
    }
    mejor
}

// categoria * 16^5 + cinco valores ordenados por (repeticiones, valor).
pub fn puntaje5(mano: [u32; 5]) -> u32 {
    let mut v: [u32; 5] = [0; 5];
    let mut palo: [u32; 5] = [0; 5];
    for i in 0..5 {
        v[i] = mano[i] % 13;
        palo[i] = mano[i] / 13;
    }
    let color = (palo[0] == palo[1])
        & (palo[0] == palo[2])
        & (palo[0] == palo[3])
        & (palo[0] == palo[4]);

    // clave = repeticiones*16 + valor, asi los pares y trios quedan adelante
    let mut clave: [u32; 5] = [0; 5];
    let mut iguales: u32 = 0; // pares ordenados iguales, contando ambos sentidos
    for i in 0..5 {
        let mut rep: u32 = 0;
        for j in 0..5 {
            rep += (v[i] == v[j]) as u32;
        }
        iguales += rep;
        clave[i] = rep * 16 + v[i];
    }
    for i in 0..4 {
        for j in 0..(4 - i) {
            if clave[j] < clave[j + 1] {
                let t = clave[j];
                clave[j] = clave[j + 1];
                clave[j + 1] = t;
            }
        }
    }
    let mut o: [u32; 5] = [0; 5];
    for i in 0..5 {
        o[i] = clave[i] % 16;
    }

    // iguales: 5 nada, 7 par, 9 doble par, 11 trio, 13 full, 17 poker
    let seguida = (iguales == 5) & (o[0] == o[4] + 4);
    let rueda = (iguales == 5) & (o[0] == 12) & (o[1] == 3);

    let mut cat: u32 = 0;
    if iguales == 7 { cat = 1; }
    if iguales == 9 { cat = 2; }
    if iguales == 11 { cat = 3; }
    if seguida | rueda { cat = 4; }
    if color { cat = 5; }
    if iguales == 13 { cat = 6; }
    if iguales == 17 { cat = 7; }
    if color & (seguida | rueda) { cat = 8; }

    let mut p = cat;
    if rueda {
        o = [3, 2, 1, 0, 0]; // A-5: el as vale como el mas bajo
    }
    for i in 0..5 {
        p = p * 16 + o[i];
    }
    p
}

fn c(valor: u32, palo: u32) -> u32 {
    palo * 13 + valor
}

#[test]
fn orden_de_categorias() {
    let manos: [[u32; 5]; 9] = [
        [c(12, 0), c(10, 1), c(8, 2), c(5, 3), c(2, 0)], // carta alta
        [c(0, 0), c(0, 1), c(2, 2), c(3, 3), c(5, 0)], // par
        [c(0, 0), c(0, 1), c(1, 2), c(1, 3), c(5, 0)], // doble par
        [c(0, 0), c(0, 1), c(0, 2), c(3, 3), c(5, 0)], // trio
        [c(12, 0), c(0, 1), c(1, 2), c(2, 3), c(3, 0)], // rueda
        [c(0, 1), c(2, 1), c(5, 1), c(7, 1), c(8, 1)], // color
        [c(0, 0), c(0, 1), c(0, 2), c(1, 3), c(1, 0)], // full
        [c(0, 0), c(0, 1), c(0, 2), c(0, 3), c(1, 0)], // poker
        [c(12, 2), c(0, 2), c(1, 2), c(2, 2), c(3, 2)], // escalera de color
    ];
    for i in 0..8 {
        assert(puntaje5(manos[i]) < puntaje5(manos[i + 1]));
    }
}

#[test]
fn desempates() {
    // la rueda pierde contra 6 alta
    assert(
        puntaje5([c(12, 0), c(0, 1), c(1, 2), c(2, 3), c(3, 0)])
            < puntaje5([c(0, 1), c(1, 2), c(2, 3), c(3, 0), c(4, 0)]),
    );
    // mismo par, mejor acompanante
    assert(
        puntaje5([c(5, 0), c(5, 1), c(3, 2), c(2, 3), c(0, 0)])
            < puntaje5([c(5, 2), c(5, 3), c(12, 2), c(2, 1), c(0, 0)]),
    );
    // palos no desempatan
    assert(
        puntaje5([c(5, 0), c(5, 1), c(3, 2), c(2, 3), c(0, 0)])
            == puntaje5([c(5, 2), c(5, 3), c(3, 0), c(2, 1), c(0, 1)]),
    );
}

#[test]
fn siete_cartas() {
    // tablero: color de palo 2; mano aporta la quinta
    let p = puntaje7([c(12, 2), c(0, 1), c(3, 2), c(5, 2), c(7, 2), c(9, 2), c(0, 0)]);
    assert(p / 1048576 == 5);
}

#[test]
fn mazo_bien() {
    let mut o: [Field; 52] = [0; 52];
    for i in 0..52 { o[i] = 51 - i as Field; }
    mazo_completo(o, 7);
}

#[test(should_fail)]
fn mazo_repetido() {
    let mut o: [Field; 52] = [0; 52];
    for i in 0..52 { o[i] = i as Field; }
    o[3] = 4;
    mazo_completo(o, 7);
}
