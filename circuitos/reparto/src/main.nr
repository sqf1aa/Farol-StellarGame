// REPARTO: el mazo es valido, y estas son su raiz y las manos selladas.
// Cada carta sale ademas cifrada: carta + mascara0 + mascara1 + mascara2.
// El jugador pide cada mascara a su farolero y es el unico que puede sumarlas.
use comun::{Aporte, ASIENTOS, h2, mazo_completo, mezclar, sellar};

fn main(
    orden0: [u32; 52], orden1: [u32; 52], orden2: [u32; 52],
    sales0: [Field; 52], sales1: [Field; 52], sales2: [Field; 52],
    masc0: [Field; 12], masc1: [Field; 12], masc2: [Field; 12],
    jugadores: pub u32,
) -> pub (Field, [Field; ASIENTOS], [Field; 12]) {
    assert((jugadores >= 2) & (jugadores <= ASIENTOS));
    let (mazo, sales) = mezclar(
        Aporte { orden: orden0, sales: sales0 },
        Aporte { orden: orden1, sales: sales1 },
        Aporte { orden: orden2, sales: sales2 },
    );
    let (sellos, raiz) = sellar(mazo, sales);
    mazo_completo(mazo, raiz);
    // el asiento p recibe las posiciones 2p y 2p+1
    let mut manos: [Field; ASIENTOS] = [0; ASIENTOS];
    let mut cifras: [Field; 12] = [0; 12];
    for p in 0..ASIENTOS {
        if p < jugadores {
            manos[p] = h2(sellos[2 * p], sellos[2 * p + 1]);
        }
    }
    for i in 0..12 {
        if i < 2 * jugadores {
            cifras[i] = mazo[i] + masc0[i] + masc1[i] + masc2[i];
        }
    }
    (raiz, manos, cifras)
}
