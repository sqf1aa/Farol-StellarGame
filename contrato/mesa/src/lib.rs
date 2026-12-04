#![no_std]
//! Farol: Hold'em con cartas ocultas. Un solo contrato lleva apuestas, bote
//! y verificación de las pruebas UltraHonk.
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, token, Address, Bytes, BytesN, Env, Vec,
};
use ultrahonk_soroban_verifier::UltraHonkVerifier;

#[cfg(test)]
mod pruebas;

// Fases de una mano
pub const ESPERA: u32 = 0;
pub const REPARTO: u32 = 1; // faroleros
pub const PREFLOP: u32 = 2;
pub const PIDE_FLOP: u32 = 3; // faroleros
pub const FLOP: u32 = 4;
pub const PIDE_TURN: u32 = 5; // faroleros
pub const TURN: u32 = 6;
pub const PIDE_RIVER: u32 = 7; // faroleros
pub const RIVER: u32 = 8;
pub const DUELO: u32 = 9; // faroleros

// Jugadas
pub const RETIRARSE: u32 = 0;
pub const PASAR: u32 = 1;
pub const IGUALAR: u32 = 2;
pub const SUBIR: u32 = 3; // monto = total al que sube su apuesta de la ronda
pub const TODO: u32 = 4;

// Circuitos
pub const C_REPARTO: u32 = 0;
pub const C_MESA: u32 = 1;
pub const C_DUELO: u32 = 2;

const ASIENTOS: u32 = 6;
// módulo del campo escalar de BN254
const P: [u8; 32] = [
    0x30, 0x64, 0x4e, 0x72, 0xe1, 0x31, 0xa0, 0x29, 0xb8, 0x50, 0x45, 0xb6, 0x81, 0x81, 0x58, 0x5d,
    0x28, 0x33, 0xe8, 0x48, 0x79, 0xb9, 0x70, 0x91, 0x43, 0xe1, 0xf5, 0x93, 0xf0, 0x00, 0x00, 0x01,
];
const DIA: u32 = 17_280;

#[contracterror]
#[repr(u32)]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum Error {
    NoExiste = 1,
    FaseIncorrecta = 2,
    MesaLlena = 3,
    EntradaInvalida = 4,
    YaSentado = 5,
    NoSentado = 6,
    FaltanJugadores = 7,
    NoEsTuTurno = 8,
    JugadaInvalida = 9,
    SubidaInvalida = 10,
    DatosInvalidos = 11,
    PruebaInvalida = 12,
    MazoRepetido = 13,
    AunHayTiempo = 14,
    SinLlave = 15,
}

#[contracttype]
#[derive(Clone, Debug)]
pub struct Jugador {
    pub dir: Address,
    pub fichas: i128,
    pub ronda: i128, // apostado en esta ronda
    pub total: i128, // apostado en toda la mano
    pub retirado: bool,
    pub actuo: bool,
}

#[contracttype]
#[derive(Clone, Debug)]
pub struct Mesa {
    pub ciega: i128, // ciega grande; la chica es la mitad
    pub min: i128,
    pub max: i128,
    pub limite: u32, // ledgers por turno
    pub fase: u32,
    pub mano: u32,
    pub boton: u32,
    pub turno: u32,
    pub apuesta: i128,
    pub subida: i128, // subida mínima
    pub ledger: u32,  // último movimiento
    pub jugadores: Vec<Jugador>,
    pub raiz: BytesN<32>,
    pub manos: Vec<BytesN<32>>,
    pub cifras: Vec<BytesN<32>>,
    pub comunes: Vec<u32>,
    pub abiertas: Vec<u32>, // 12 cartas del último duelo (99 = no se mostró)
    pub premios: Vec<i128>, // lo cobrado por asiento en la última mano
}

#[contracttype]
enum Clave {
    Admin,
    Crupier,
    Token,
    Siguiente,
    Vk(u32),
    Mesa(u32),
    Mazo(BytesN<32>),
}

#[contract]
pub struct Farol;

#[contractimpl]
impl Farol {
    pub fn __constructor(env: Env, admin: Address, crupier: Address, token: Address) {
        let s = env.storage().instance();
        s.set(&Clave::Admin, &admin);
        s.set(&Clave::Crupier, &crupier);
        s.set(&Clave::Token, &token);
        s.set(&Clave::Siguiente, &0u32);
    }

    /// Guarda la llave de verificación de un circuito. Solo se escribe una vez.
    pub fn poner_llave(env: Env, circuito: u32, vk: Bytes) -> Result<(), Error> {
        let admin: Address = env.storage().instance().get(&Clave::Admin).unwrap();
        admin.require_auth();
        let k = Clave::Vk(circuito);
        if circuito > C_DUELO || env.storage().instance().has(&k) {
            return Err(Error::DatosInvalidos);
        }
        UltraHonkVerifier::new(&env, &vk).map_err(|_| Error::DatosInvalidos)?;
        env.storage().instance().set(&k, &vk);
        Ok(())
    }

    pub fn crear(env: Env, quien: Address, ciega: i128, min: i128, max: i128, limite: u32) -> Result<u32, Error> {
        quien.require_auth();
        if ciega < 2 || min < ciega || max < min || limite < 6 {
            return Err(Error::DatosInvalidos);
        }
        let id: u32 = env.storage().instance().get(&Clave::Siguiente).unwrap();
        env.storage().instance().set(&Clave::Siguiente, &(id + 1));
        let m = Mesa {
            ciega,
            min,
            max,
            limite,
            fase: ESPERA,
            mano: 0,
            boton: 0,
            turno: 0,
            apuesta: 0,
            subida: ciega,
            ledger: env.ledger().sequence(),
            jugadores: Vec::new(&env),
            raiz: BytesN::from_array(&env, &[0; 32]),
            manos: Vec::new(&env),
            cifras: Vec::new(&env),
            comunes: Vec::new(&env),
            abiertas: Vec::new(&env),
            premios: Vec::new(&env),
        };
        guardar(&env, id, &m);
        Ok(id)
    }

    pub fn ver(env: Env, id: u32) -> Result<Mesa, Error> {
        leer(&env, id)
    }

    pub fn cuantas(env: Env) -> u32 {
        env.storage().instance().get(&Clave::Siguiente).unwrap()
    }

    pub fn sentarse(env: Env, id: u32, quien: Address, entrada: i128) -> Result<(), Error> {
        quien.require_auth();
        let mut m = leer(&env, id)?;
        en_fase(&m, ESPERA)?;
        if m.jugadores.len() >= ASIENTOS {
            return Err(Error::MesaLlena);
        }
        if entrada < m.min || entrada > m.max {
            return Err(Error::EntradaInvalida);
        }
        if m.jugadores.iter().any(|j| j.dir == quien) {
            return Err(Error::YaSentado);
        }
        fichas(&env).transfer(&quien, &env.current_contract_address(), &entrada);
        m.jugadores.push_back(Jugador {
            dir: quien,
            fichas: entrada,
            ronda: 0,
            total: 0,
            retirado: false,
            actuo: false,
        });
        limpiar_resultado(&env, &mut m);
        guardar(&env, id, &m);
        Ok(())
    }

    pub fn levantarse(env: Env, id: u32, quien: Address) -> Result<(), Error> {
        quien.require_auth();
        let mut m = leer(&env, id)?;
        en_fase(&m, ESPERA)?;
        let i = m.jugadores.iter().position(|j| j.dir == quien).ok_or(Error::NoSentado)? as u32;
        let j = m.jugadores.get_unchecked(i);
        m.jugadores.remove(i);
        limpiar_resultado(&env, &mut m);
        guardar(&env, id, &m);
        if j.fichas > 0 {
            fichas(&env).transfer(&env.current_contract_address(), &quien, &j.fichas);
        }
        Ok(())
    }

    /// Empieza una mano: cobra ciegas y llama a los faroleros.
    pub fn empezar(env: Env, id: u32, quien: Address) -> Result<(), Error> {
        quien.require_auth();
        let mut m = leer(&env, id)?;
        en_fase(&m, ESPERA)?;
        if !m.jugadores.iter().any(|j| j.dir == quien) {
            return Err(Error::NoSentado);
        }
        // quien quedó sin fichas deja su asiento
        let mut quedan = Vec::new(&env);
        for mut j in m.jugadores.iter() {
            if j.fichas > 0 {
                j.ronda = 0;
                j.total = 0;
                j.retirado = false;
                j.actuo = false;
                quedan.push_back(j);
            }
        }
        m.jugadores = quedan;
        let n = m.jugadores.len();
        if n < 2 {
            return Err(Error::FaltanJugadores);
        }
        limpiar_resultado(&env, &mut m);
        m.manos = Vec::new(&env);
        m.cifras = Vec::new(&env);
        m.comunes = Vec::new(&env);
        m.mano += 1;
        m.boton = (m.boton + 1) % n;
        // mano a mano, el botón paga la ciega chica
        let chica = if n == 2 { m.boton } else { (m.boton + 1) % n };
        let grande = (chica + 1) % n;
        let (c, g) = (m.ciega / 2, m.ciega);
        apostar(&mut m, chica, c);
        apostar(&mut m, grande, g);
        m.apuesta = m.ciega;
        m.subida = m.ciega;
        m.turno = grande; // se avanza al repartir
        m.fase = REPARTO;
        m.ledger = env.ledger().sequence();
        guardar(&env, id, &m);
        Ok(())
    }

    /// Los faroleros entregan el mazo sellado y su prueba.
    pub fn repartir(
        env: Env,
        id: u32,
        raiz: BytesN<32>,
        manos: Vec<BytesN<32>>,
        cifras: Vec<BytesN<32>>,
        prueba: Bytes,
    ) -> Result<(), Error> {
        solo_crupier(&env);
        let mut m = leer(&env, id)?;
        en_fase(&m, REPARTO)?;
        if manos.len() != ASIENTOS || cifras.len() != 2 * ASIENTOS {
            return Err(Error::DatosInvalidos);
        }
        // un mazo no se puede volver a usar (ni disfrazado como raiz + p)
        if raiz.to_array() >= P {
            return Err(Error::DatosInvalidos);
        }
        let k = Clave::Mazo(raiz.clone());
        if env.storage().persistent().has(&k) {
            return Err(Error::MazoRepetido);
        }
        let mut pi = Bytes::new(&env);
        num(&mut pi, m.jugadores.len());
        campo(&mut pi, &raiz);
        manos.iter().for_each(|x| campo(&mut pi, &x));
        cifras.iter().for_each(|x| campo(&mut pi, &x));
        verificar(&env, C_REPARTO, &prueba, &pi)?;

        env.storage().persistent().set(&k, &true);
        env.storage().persistent().extend_ttl(&k, DIA, 30 * DIA);
        m.raiz = raiz;
        m.manos = manos;
        m.cifras = cifras;
        m.fase = PREFLOP;
        seguir(&env, &mut m);
        guardar(&env, id, &m);
        Ok(())
    }

    /// Los faroleros destapan flop (3), turn (1) o river (1).
    pub fn destapar(env: Env, id: u32, cartas: Vec<u32>, prueba: Bytes) -> Result<(), Error> {
        solo_crupier(&env);
        let mut m = leer(&env, id)?;
        let cuantas = match m.fase {
            PIDE_FLOP => 3,
            PIDE_TURN | PIDE_RIVER => 1,
            _ => return Err(Error::FaseIncorrecta),
        };
        if cartas.len() != cuantas {
            return Err(Error::DatosInvalidos);
        }
        let mut pi = Bytes::new(&env);
        campo(&mut pi, &m.raiz);
        num(&mut pi, 2 * m.jugadores.len() + m.comunes.len());
        num(&mut pi, cuantas);
        for i in 0..3 {
            num(&mut pi, cartas.get(i).unwrap_or(0));
        }
        verificar(&env, C_MESA, &prueba, &pi)?;

        m.comunes.append(&cartas);
        m.fase += 1;
        for i in 0..m.jugadores.len() {
            let mut j = m.jugadores.get_unchecked(i);
            j.ronda = 0;
            j.actuo = false;
            m.jugadores.set(i, j);
        }
        m.apuesta = 0;
        m.subida = m.ciega;
        m.turno = m.boton;
        seguir(&env, &mut m);
        guardar(&env, id, &m);
        Ok(())
    }

    /// Los faroleros abren las manos vivas; la prueba trae los puntajes.
    pub fn resolver(
        env: Env,
        id: u32,
        c1: Vec<u32>,
        c2: Vec<u32>,
        puntos: Vec<u32>,
        prueba: Bytes,
    ) -> Result<(), Error> {
        solo_crupier(&env);
        let mut m = leer(&env, id)?;
        en_fase(&m, DUELO)?;
        if c1.len() != ASIENTOS || c2.len() != ASIENTOS || puntos.len() != ASIENTOS {
            return Err(Error::DatosInvalidos);
        }
        let mut pi = Bytes::new(&env);
        num(&mut pi, m.jugadores.len());
        for i in 0..ASIENTOS {
            num(&mut pi, vivo(&m, i) as u32);
        }
        m.manos.iter().for_each(|x| campo(&mut pi, &x));
        campo(&mut pi, &m.raiz);
        m.comunes.iter().for_each(|x| num(&mut pi, x));
        for v in [&c1, &c2, &puntos] {
            v.iter().for_each(|x| num(&mut pi, x));
        }
        verificar(&env, C_DUELO, &prueba, &pi)?;

        for i in 0..ASIENTOS {
            let v = vivo(&m, i);
            m.abiertas.push_back(if v { c1.get_unchecked(i) } else { 99 });
            m.abiertas.push_back(if v { c2.get_unchecked(i) } else { 99 });
        }
        pagar(&env, &mut m, &puntos);
        guardar(&env, id, &m);
        Ok(())
    }

    pub fn jugar(env: Env, id: u32, quien: Address, jugada: u32, monto: i128) -> Result<(), Error> {
        quien.require_auth();
        let mut m = leer(&env, id)?;
        if !apostando(m.fase) {
            return Err(Error::FaseIncorrecta);
        }
        let i = m.turno;
        let mut j = m.jugadores.get_unchecked(i);
        if j.dir != quien {
            return Err(Error::NoEsTuTurno);
        }
        let falta = m.apuesta - j.ronda;
        match jugada {
            RETIRARSE => {
                j.retirado = true;
                m.jugadores.set(i, j);
            }
            PASAR if falta == 0 => {}
            IGUALAR if falta > 0 => apostar(&mut m, i, falta),
            SUBIR => {
                if monto < m.apuesta + m.subida || monto - j.ronda > j.fichas {
                    return Err(Error::SubidaInvalida);
                }
                subir(&mut m, i, monto);
            }
            TODO => {
                let hasta = j.ronda + j.fichas;
                if hasta > m.apuesta {
                    subir(&mut m, i, hasta);
                } else {
                    apostar(&mut m, i, j.fichas);
                }
            }
            _ => return Err(Error::JugadaInvalida),
        }
        let mut j = m.jugadores.get_unchecked(i);
        j.actuo = true;
        m.jugadores.set(i, j);
        seguir(&env, &mut m);
        guardar(&env, id, &m);
        Ok(())
    }

    /// Cualquiera puede destrabar la mesa: el jugador lento se retira, y si
    /// fallan los faroleros cada quien recupera lo apostado.
    pub fn vencer(env: Env, id: u32) -> Result<(), Error> {
        let mut m = leer(&env, id)?;
        if m.fase == ESPERA {
            return Err(Error::FaseIncorrecta);
        }
        let turno_de_jugador = apostando(m.fase);
        let limite = if turno_de_jugador { m.limite } else { m.limite * 5 };
        if env.ledger().sequence() - m.ledger < limite {
            return Err(Error::AunHayTiempo);
        }
        if turno_de_jugador {
            let mut j = m.jugadores.get_unchecked(m.turno);
            j.retirado = true;
            m.jugadores.set(m.turno, j);
            seguir(&env, &mut m);
        } else {
            for i in 0..m.jugadores.len() {
                let mut j = m.jugadores.get_unchecked(i);
                j.fichas += j.total;
                j.total = 0;
                j.ronda = 0;
                m.jugadores.set(i, j);
            }
            m.fase = ESPERA;
            m.ledger = env.ledger().sequence();
        }
        guardar(&env, id, &m);
        Ok(())
    }
}

// ---------- almacenamiento ----------

fn leer(env: &Env, id: u32) -> Result<Mesa, Error> {
    env.storage().persistent().get(&Clave::Mesa(id)).ok_or(Error::NoExiste)
}

fn guardar(env: &Env, id: u32, m: &Mesa) {
    let k = Clave::Mesa(id);
    env.storage().persistent().set(&k, m);
    env.storage().persistent().extend_ttl(&k, DIA, 30 * DIA);
    env.storage().instance().extend_ttl(DIA, 30 * DIA);
}

fn fichas(env: &Env) -> token::Client<'_> {
    let t: Address = env.storage().instance().get(&Clave::Token).unwrap();
    token::Client::new(env, &t)
}

fn solo_crupier(env: &Env) {
    let c: Address = env.storage().instance().get(&Clave::Crupier).unwrap();
    c.require_auth();
}

fn limpiar_resultado(env: &Env, m: &mut Mesa) {
    m.abiertas = Vec::new(env);
    m.premios = Vec::new(env);
}

// ---------- reglas ----------

fn en_fase(m: &Mesa, fase: u32) -> Result<(), Error> {
    if m.fase == fase { Ok(()) } else { Err(Error::FaseIncorrecta) }
}

fn apostando(fase: u32) -> bool {
    matches!(fase, PREFLOP | FLOP | TURN | RIVER)
}

fn vivo(m: &Mesa, i: u32) -> bool {
    m.jugadores.get(i).map_or(false, |j| !j.retirado)
}

fn apostar(m: &mut Mesa, i: u32, monto: i128) {
    let mut j = m.jugadores.get_unchecked(i);
    let x = monto.min(j.fichas);
    j.fichas -= x;
    j.ronda += x;
    j.total += x;
    m.jugadores.set(i, j);
}

fn subir(m: &mut Mesa, i: u32, hasta: i128) {
    let j = m.jugadores.get_unchecked(i);
    apostar(m, i, hasta - j.ronda);
    let salto = hasta - m.apuesta;
    if salto > m.subida {
        m.subida = salto;
    }
    m.apuesta = hasta;
}

/// Pasa el turno, o cierra la ronda si ya no falta nadie.
fn seguir(env: &Env, m: &mut Mesa) {
    m.ledger = env.ledger().sequence();
    let n = m.jugadores.len();
    let vivos = (0..n).filter(|i| vivo(m, *i)).count();
    if vivos == 1 {
        // todos se retiraron: gana sin mostrar cartas
        let mut puntos = Vec::new(env);
        for _ in 0..ASIENTOS {
            puntos.push_back(0);
        }
        return pagar(env, m, &puntos);
    }
    let con_fichas = (0..n).filter(|i| vivo(m, *i) && m.jugadores.get_unchecked(*i).fichas > 0).count();
    for k in 1..=n {
        let i = (m.turno + k) % n;
        let j = m.jugadores.get_unchecked(i);
        if j.retirado || j.fichas == 0 {
            continue;
        }
        let debe = j.ronda < m.apuesta;
        // si es el único con fichas solo decide cuando debe igualar
        if debe || (!j.actuo && con_fichas > 1) {
            m.turno = i;
            return;
        }
    }
    m.fase += 1;
}

/// Reparte el bote por niveles (botes laterales y empates incluidos).
fn pagar(env: &Env, m: &mut Mesa, puntos: &Vec<u32>) {
    let n = m.jugadores.len();
    let mut premios: Vec<i128> = Vec::new(env);
    for _ in 0..n {
        premios.push_back(0);
    }
    let mut piso: i128 = 0;
    let mut sobrante: i128 = 0; // capas sin jugadores vivos
    let mut ultimos: Vec<u32> = Vec::new(env);
    loop {
        let techo = m.jugadores.iter().map(|j| j.total).filter(|t| *t > piso).min();
        let Some(techo) = techo else { break };
        let mut bote: i128 = 0;
        let mut mejor: Option<u32> = None;
        let mut ganan: Vec<u32> = Vec::new(env);
        for i in 0..n {
            let j = m.jugadores.get_unchecked(i);
            if j.total < techo {
                continue;
            }
            bote += techo - piso;
            if j.retirado {
                continue;
            }
            let p = puntos.get_unchecked(i);
            if mejor.map_or(true, |x| p > x) {
                mejor = Some(p);
                ganan = Vec::new(env);
            }
            if mejor == Some(p) {
                ganan.push_back(i);
            }
        }
        if ganan.is_empty() {
            sobrante += bote;
        } else {
            repartir_entre(&mut premios, &ganan, bote);
            ultimos = ganan;
        }
        piso = techo;
    }
    if sobrante > 0 && !ultimos.is_empty() {
        repartir_entre(&mut premios, &ultimos, sobrante);
    } else if sobrante > 0 {
        // nadie vivo puso fichas (p. ej. se retiraron las ciegas): gana el que queda
        for i in 0..n {
            if vivo(m, i) {
                premios.set(i, sobrante);
                break;
            }
        }
    }
    for i in 0..n {
        let mut j = m.jugadores.get_unchecked(i);
        j.fichas += premios.get_unchecked(i);
        j.total = 0;
        j.ronda = 0;
        m.jugadores.set(i, j);
    }
    m.premios = premios;
    m.apuesta = 0;
    m.fase = ESPERA;
    m.ledger = env.ledger().sequence();
}

fn repartir_entre(premios: &mut Vec<i128>, ganan: &Vec<u32>, bote: i128) {
    let parte = bote / ganan.len() as i128;
    let mut resto = bote - parte * ganan.len() as i128;
    for i in ganan.iter() {
        premios.set(i, premios.get_unchecked(i) + parte + resto);
        resto = 0; // la ficha suelta va al primero
    }
}

// ---------- pruebas ZK ----------
// Las entradas públicas SIEMPRE se arman con el estado del contrato, así una
// prueba válida de otra mano no sirve aquí.

fn num(b: &mut Bytes, x: u32) {
    b.extend_from_array(&[0; 28]);
    b.extend_from_array(&x.to_be_bytes());
}

fn campo(b: &mut Bytes, x: &BytesN<32>) {
    b.extend_from_array(&x.to_array());
}

pub fn verificar_real(env: &Env, circuito: u32, prueba: &Bytes, pi: &Bytes) -> Result<(), Error> {
    let vk: Bytes = env.storage().instance().get(&Clave::Vk(circuito)).ok_or(Error::SinLlave)?;
    UltraHonkVerifier::new(env, &vk)
        .and_then(|v| v.verify(prueba, pi))
        .map_err(|_| Error::PruebaInvalida)
}

#[cfg(not(test))]
use verificar_real as verificar;

// En las pruebas de reglas, "prueba" = keccak(circuito || entradas públicas):
// así también se comprueba que las entradas salen del estado correcto.
#[cfg(test)]
fn verificar(env: &Env, circuito: u32, prueba: &Bytes, pi: &Bytes) -> Result<(), Error> {
    let _ = Error::SinLlave;
    if *prueba == pruebas::falsa(env, circuito, pi) { Ok(()) } else { Err(Error::PruebaInvalida) }
}
