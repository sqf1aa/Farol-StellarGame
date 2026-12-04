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
