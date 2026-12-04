extern crate std;
use super::*;
use soroban_sdk::{testutils::{Address as _, Ledger}, vec, Env};

pub fn falsa(env: &Env, circuito: u32, pi: &Bytes) -> Bytes {
    let mut b = Bytes::new(env);
    num(&mut b, circuito);
    b.append(pi);
    Bytes::from_array(env, &env.crypto().keccak256(&b).to_array())
}

struct T { env: Env, c: FarolClient<'static>, p: std::vec::Vec<Address>, tok: Address }

fn nuevo(entradas: &[i128]) -> T {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let tok = env.register_stellar_asset_contract_v2(admin.clone()).address();
    let id = env.register(Farol, (admin.clone(), admin.clone(), tok.clone()));
    let c = FarolClient::new(&env, &id);
    c.crear(&admin, &10, &20, &1000, &10);
    let mut p = std::vec::Vec::new();
    for e in entradas {
        let a = Address::generate(&env);
        token::StellarAssetClient::new(&env, &tok).mint(&a, &1000);
        c.sentarse(&0, &a, e);
        p.push(a);
    }
    c.empezar(&0, &p[0]);
    T { env, c, p, tok }
}

impl T {
    fn m(&self) -> Mesa { self.c.ver(&0) }
    fn repartir(&self, k: u8) {
        let e = &self.env;
        let raiz = BytesN::from_array(e, &[k; 32]);
        let cero = BytesN::from_array(e, &[0; 32]);
        let (mut manos, mut cifras) = (Vec::new(e), Vec::new(e));
        for _ in 0..6 { manos.push_back(cero.clone()); }
        for _ in 0..12 { cifras.push_back(cero.clone()); }
        let mut pi = Bytes::new(e);
        num(&mut pi, self.m().jugadores.len());
        campo(&mut pi, &raiz);
        for _ in 0..18 { campo(&mut pi, &cero); }
        self.c.repartir(&0, &raiz, &manos, &cifras, &falsa(e, C_REPARTO, &pi));
    }
    fn destapar(&self, cartas: &[u32]) {
        let e = &self.env;
        let m = self.m();
        let mut pi = Bytes::new(e);
        campo(&mut pi, &m.raiz);
        num(&mut pi, 2 * m.jugadores.len() + m.comunes.len());
        num(&mut pi, cartas.len() as u32);
        for i in 0..3 { num(&mut pi, *cartas.get(i).unwrap_or(&0)); }
        let mut v = Vec::new(e);
        cartas.iter().for_each(|x| v.push_back(*x));
        self.c.destapar(&0, &v, &falsa(e, C_MESA, &pi));
    }
    fn resolver(&self, pts: [u32; 6]) {
        let e = &self.env;
        let m = self.m();
        let mut pi = Bytes::new(e);
        num(&mut pi, m.jugadores.len());
        for i in 0..6 { num(&mut pi, vivo(&m, i) as u32); }
        m.manos.iter().for_each(|x| campo(&mut pi, &x));
        campo(&mut pi, &m.raiz);
        m.comunes.iter().for_each(|x| num(&mut pi, x));
        for _ in 0..12 { num(&mut pi, 0); }
        pts.iter().for_each(|x| num(&mut pi, *x));
        let z = vec![e, 0, 0, 0, 0, 0, 0];
        self.c.resolver(&0, &z, &z, &Vec::from_array(e, pts), &falsa(e, C_DUELO, &pi));
    }
    fn j(&self, jugada: u32, monto: i128) {
        let m = self.m();
        self.c.jugar(&0, &m.jugadores.get_unchecked(m.turno).dir, &jugada, &monto);
    }
    fn f(&self) -> std::vec::Vec<i128> { self.m().jugadores.iter().map(|j| j.fichas).collect() }
}

#[test]
fn mano_completa_y_empate() {
    let t = nuevo(&[100, 100]);
    assert_eq!(t.f(), [90, 95]); // botón (asiento 1) paga la chica
    t.repartir(1);
    assert_eq!(t.m().turno, 1);
    t.j(IGUALAR, 0);
    t.j(PASAR, 0); // la grande tiene opción
    t.destapar(&[1, 2, 3]);
    assert_eq!(t.m().turno, 0); // después del flop habla la grande
    t.j(SUBIR, 20);
    t.j(IGUALAR, 0);
    t.destapar(&[4]);
    t.j(PASAR, 0);
    t.j(PASAR, 0);
    t.destapar(&[5]);
    t.j(PASAR, 0);
    t.j(PASAR, 0);
    assert_eq!(t.m().fase, DUELO);
    t.resolver([7, 7, 0, 0, 0, 0]);
    assert_eq!(t.f(), [100, 100]);
    assert_eq!(t.m().fase, ESPERA);
}

#[test]
fn retirarse_paga_y_se_puede_cobrar() {
    let t = nuevo(&[100, 100]);
    t.repartir(1);
    t.j(RETIRARSE, 0);
    assert_eq!(t.f(), [105, 95]);
    t.c.levantarse(&0, &t.p[0]);
    assert_eq!(token::Client::new(&t.env, &t.tok).balance(&t.p[0]), 1005);
}

#[test]
fn botes_laterales() {
    // botón = 1, chica = 2, grande = 0
    let t = nuevo(&[300, 100, 200]);
    t.repartir(1);
    assert_eq!(t.m().turno, 1);
    t.j(TODO, 0); // 100
    t.j(TODO, 0); // 200
    t.j(IGUALAR, 0); // 200
    assert_eq!(t.m().fase, PIDE_FLOP);
    // nadie más puede apostar: se destapa de corrido
    t.destapar(&[1, 2, 3]);
    t.destapar(&[4]);
    t.destapar(&[5]);
    assert_eq!(t.m().fase, DUELO);
    t.resolver([5, 9, 7, 0, 0, 0]);
    assert_eq!(t.f(), [100, 300, 200]);
}

#[test]
fn todo_corto_devuelve_lo_no_igualado() {
    let t = nuevo(&[300, 50]);
    t.repartir(1);
    t.j(IGUALAR, 0);
    t.j(TODO, 0); // 300
    t.j(IGUALAR, 0); // solo le alcanza para 50
    t.destapar(&[1, 2, 3]);
    t.destapar(&[4]);
    t.destapar(&[5]);
    t.resolver([1, 2, 0, 0, 0, 0]);
    assert_eq!(t.f(), [250, 100]);
}

#[test]
fn tiempos() {
    let t = nuevo(&[100, 100]);
    assert!(t.c.try_vencer(&0).is_err());
    t.env.ledger().with_mut(|l| l.sequence_number += 50);
    t.c.vencer(&0); // faroleros caídos: se devuelve todo
    assert_eq!(t.f(), [100, 100]);
    t.c.empezar(&0, &t.p[0]);
    t.repartir(1);
    t.env.ledger().with_mut(|l| l.sequence_number += 10);
    t.c.vencer(&0); // jugador lento se retira
    assert_eq!(t.m().fase, ESPERA);
    assert_eq!(t.f().iter().sum::<i128>(), 200);
}

#[test]
fn rechazos() {
    let t = nuevo(&[100, 100]);
    let e = &t.env;
    let z = BytesN::from_array(e, &[0; 32]);
    let (mut manos, mut cifras) = (Vec::new(e), Vec::new(e));
    for _ in 0..6 { manos.push_back(z.clone()); }
    for _ in 0..12 { cifras.push_back(z.clone()); }
    assert_eq!(t.c.try_repartir(&0, &z, &manos, &cifras, &Bytes::new(e)), Err(Ok(Error::PruebaInvalida)));
    t.repartir(1);
    assert_eq!(t.c.try_jugar(&0, &t.p[0], &IGUALAR, &0), Err(Ok(Error::NoEsTuTurno)));
    assert_eq!(t.c.try_jugar(&0, &t.p[1], &PASAR, &0), Err(Ok(Error::JugadaInvalida)));
    assert_eq!(t.c.try_jugar(&0, &t.p[1], &SUBIR, &15), Err(Ok(Error::SubidaInvalida)));
    assert_eq!(t.c.try_levantarse(&0, &t.p[1]), Err(Ok(Error::FaseIncorrecta)));
    t.j(RETIRARSE, 0);
    t.c.empezar(&0, &t.p[0]);
    // reusar el mazo de la mano anterior
    let r = BytesN::from_array(e, &[1; 32]);
    assert_eq!(t.c.try_repartir(&0, &r, &manos, &cifras, &Bytes::new(e)), Err(Ok(Error::MazoRepetido)));
}

#[test]
fn mazo_sin_perder_fichas_con_retirados() {
    // 3 jugadores; las ciegas se retiran ante una apuesta
    let t = nuevo(&[100, 100, 100]);
    t.repartir(1);
    t.j(SUBIR, 30);
    t.j(RETIRARSE, 0);
    t.j(RETIRARSE, 0);
    assert_eq!(t.f(), [90, 115, 95]);
}

// Pruebas UltraHonk reales generadas por los tres faroleros.
// Se crean con: npm run muestras
#[test]
fn verifica_pruebas_reales() {
    let hex = |s: &str| -> std::vec::Vec<u8> {
        (0..s.len() / 2).map(|i| u8::from_str_radix(&s[2 * i..2 * i + 2], 16).unwrap()).collect()
    };
    for (c, nombre) in [(C_REPARTO, "reparto"), (C_MESA, "mesa"), (C_DUELO, "duelo")] {
        let env = Env::default();
        env.mock_all_auths();
        env.cost_estimate().budget().reset_unlimited();
        let a = Address::generate(&env);
        let id = env.register(Farol, (a.clone(), a.clone(), a.clone()));
        let dir = std::format!("{}/muestras/{}", env!("CARGO_MANIFEST_DIR"), nombre);
        let lee = |ext: &str| {
            let t = std::fs::read_to_string(std::format!("{dir}.{ext}")).unwrap();
            Bytes::from_slice(&env, &hex(t.trim()))
        };
        let (vk, prueba, pi) = (lee("vk"), lee("prueba"), lee("publicos"));
        FarolClient::new(&env, &id).poner_llave(&c, &vk);
        env.as_contract(&id, || {
            env.cost_estimate().budget().reset_unlimited();
            assert_eq!(verificar_real(&env, c, &prueba, &pi), Ok(()), "{nombre}");
            std::println!("{nombre}: {} instrucciones", env.cost_estimate().budget().cpu_instruction_cost());
            // cambiar cualquier entrada pública o recortar la prueba la invalida
            for k in 0..pi.len() / 32 {
                let mut mala = pi.clone();
                let pos = k * 32 + 31;
                mala.set(pos, mala.get_unchecked(pos) ^ 1);
                env.cost_estimate().budget().reset_unlimited();
                assert!(verificar_real(&env, c, &prueba, &mala).is_err(), "{nombre} {k}");
            }
            assert!(verificar_real(&env, c, &prueba.slice(0..prueba.len() - 32), &pi).is_err());
        });
    }
}

// Costo dentro de wasm (lo que cobra la red).
// cargo test --release costo -- --ignored --nocapture
#[test]
#[ignore]
fn costo_en_wasm() {
    let w = std::fs::read(std::env::var("FAROL_WASM").unwrap()).unwrap();
    let env = Env::default();
    env.mock_all_auths();
    env.cost_estimate().budget().reset_unlimited();
    let a = Address::generate(&env);
    let t = env.register_stellar_asset_contract_v2(a.clone()).address();
    let id = env.register(w.as_slice(), (a.clone(), a.clone(), t.clone()));
    let c = FarolClient::new(&env, &id);
    let lee = |n: &str| {
        let t = std::fs::read_to_string(std::format!("{}/muestras/reparto.{n}", env!("CARGO_MANIFEST_DIR"))).unwrap();
        let v: std::vec::Vec<u8> = (0..t.len() / 2).map(|i| u8::from_str_radix(&t[2 * i..2 * i + 2], 16).unwrap()).collect();
        v
    };
    c.poner_llave(&0, &Bytes::from_slice(&env, &lee("vk")));
    c.crear(&a, &10, &20, &1000, &10);
    for _ in 0..2 {
        let p = Address::generate(&env);
        token::StellarAssetClient::new(&env, &t).mint(&p, &100);
        c.sentarse(&0, &p, &100);
    }
    c.empezar(&0, &c.ver(&0).jugadores.get_unchecked(0).dir);
    let pi = lee("publicos");
    let campo = |i: usize| BytesN::from_array(&env, pi[32 * i..32 * i + 32].try_into().unwrap());
    let (mut manos, mut cifras) = (Vec::new(&env), Vec::new(&env));
    for i in 2..8 { manos.push_back(campo(i)); }
    for i in 8..20 { cifras.push_back(campo(i)); }
    let prueba = Bytes::from_slice(&env, &lee("prueba"));
    env.cost_estimate().budget().reset_unlimited();
    c.repartir(&0, &campo(1), &manos, &cifras, &prueba);
    std::println!("CPU {} MEM {}", env.cost_estimate().budget().cpu_instruction_cost(), env.cost_estimate().budget().memory_bytes_cost());
}
