#!/usr/bin/env bash
# Instala nargo y co-noir en .local/, compila los circuitos y crea llaves.
# Necesita: node 22+, rust 1.90+, stellar CLI, openssl, curl, git.
set -euo pipefail
cd "$(dirname "$0")/.."
NOIR=1.0.0-beta.17
COSNARKS=dc278ee4e072c911b3f7ed2e456bd19bdb19e43b # el binario 0.7.0 publicado NO sirve: usa otro formato
mkdir -p .local/bin .local/crs
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) T=aarch64-apple-darwin ;; Darwin-x86_64) T=x86_64-apple-darwin ;;
  Linux-aarch64) T=aarch64-unknown-linux-gnu ;; *) T=x86_64-unknown-linux-gnu ;;
esac
if [ ! -x .local/bin/nargo ]; then
  curl -fsSL "https://github.com/noir-lang/noir/releases/download/v$NOIR/nargo-$T.tar.gz" | tar xz -C .local/bin nargo
fi
if [ ! -x .local/bin/co-noir ]; then
  [ -d .local/co-snarks ] || git clone --filter=blob:none https://github.com/TaceoLabs/co-snarks .local/co-snarks
  git -C .local/co-snarks checkout -q "$COSNARKS"
  (cd .local/co-snarks && CARGO_PROFILE_RELEASE_DEBUG=0 CARGO_TARGET_DIR=target cargo build --release -p co-noir --bin co-noir)
  cp .local/co-snarks/target/release/co-noir .local/bin/
fi
bash herramientas/certs.sh
[ -f .local/crs/bn254_g1.dat ] || .local/bin/co-noir download-crs --crs .local/crs/bn254_g1.dat --num-points 262145
for c in reparto mesa duelo; do
  (cd "circuitos/$c" && ../../.local/bin/nargo compile)
  .local/bin/co-noir create-vk --circuit "circuitos/$c/target/$c.json" --crs .local/crs/bn254_g1.dat --hasher keccak --vk ".local/vk_$c"
done
rustup target add wasm32v1-none
npm install
[ -f .local/crupier.json ] || echo "Listo. Falta desplegar tu contrato: npm run desplegar"
