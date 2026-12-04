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
