// DUELO: las cartas abiertas son las del mazo sellado, y estos son sus puntajes.
// Para abrirlas los faroleros sueltan las mascaras de los jugadores vivos (y solo
// esas). Las manos retiradas (vivos[p] == 0) entran como 0: nunca se revelan.
use comun::{Aporte, ASIENTOS, h2, mezclar, puntaje7, sellar};

fn main(
    orden0: [u32; 52], orden1: [u32; 52], orden2: [u32; 52],
    sales0: [Field; 52], sales1: [Field; 52], sales2: [Field; 52],
    jugadores: pub u32,
    vivos: pub [u32; ASIENTOS],
    manos: pub [Field; ASIENTOS],
    raiz: pub Field,
    comunes: pub [u32; 5],
    carta1: pub [u32; ASIENTOS],
    carta2: pub [u32; ASIENTOS],
) -> pub [u32; ASIENTOS] {
    assert((jugadores >= 2) & (jugadores <= ASIENTOS));
    let (mazo, sales) = mezclar(
        Aporte { orden: orden0, sales: sales0 },
        Aporte { orden: orden1, sales: sales1 },
        Aporte { orden: orden2, sales: sales2 },
    );
    let (sellos, r) = sellar(mazo, sales);
    assert(r == raiz, "otro mazo");

    // la mesa siempre son las 5 cartas que siguen a las manos
    for n in 2..(ASIENTOS + 1) {
        let si = (n == jugadores) as Field;
        for i in 0..5 {
            assert(si * (mazo[2 * n + i] - comunes[i] as Field) == 0, "otra mesa");
        }
    }

    let mut puntos: [u32; ASIENTOS] = [0; ASIENTOS];
    for p in 0..ASIENTOS {
        assert(vivos[p] < 2);
        if vivos[p] == 1 {
            assert(p < jugadores);
        }
        let v = vivos[p] as Field;
        assert(v * (mazo[2 * p] - carta1[p] as Field) == 0, "otra carta");
        assert(v * (mazo[2 * p + 1] - carta2[p] as Field) == 0, "otra carta");
        assert(v * (h2(sellos[2 * p], sellos[2 * p + 1]) - manos[p]) == 0, "otra mano");
        let s = puntaje7([
            carta1[p], carta2[p], comunes[0], comunes[1], comunes[2], comunes[3], comunes[4],
        ]);
        puntos[p] = s * vivos[p];
    }
    // El contrato reparte el bote con los puntos (empates y botes laterales).
    puntos
}
