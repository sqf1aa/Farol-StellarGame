// MESA: las cartas comunitarias reveladas son las del mazo sellado.
// El contrato fija `desde` y `cuantas`, asi no se puede elegir que destapar.
use comun::{Aporte, mezclar, sellar};

fn main(
    orden0: [u32; 52], orden1: [u32; 52], orden2: [u32; 52],
    sales0: [Field; 52], sales1: [Field; 52], sales2: [Field; 52],
    raiz: pub Field,
    desde: pub u32,
    cuantas: pub u32,
) -> pub [Field; 3] {
    assert((cuantas == 1) | (cuantas == 3));
    assert(desde <= 49);
    let (mazo, sales) = mezclar(
        Aporte { orden: orden0, sales: sales0 },
        Aporte { orden: orden1, sales: sales1 },
        Aporte { orden: orden2, sales: sales2 },
    );
    let (_, r) = sellar(mazo, sales);
    assert(r == raiz, "otro mazo");
    let mut cartas: [Field; 3] = [0; 3];
    for i in 0..3 {
        if i < cuantas {
            cartas[i] = mazo[desde + i];
        }
    }
    cartas
}
