#!/usr/bin/env bash
# Certificados TLS entre los tres faroleros (solo para desarrollo local).
set -euo pipefail
cd "$(dirname "$0")/.."; mkdir -p .local/certs
for i in 0 1 2; do
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 365 -subj "/CN=farolero$i" \
    -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" -addext "basicConstraints=critical,CA:FALSE" \
    -outform DER -keyout .local/certs/k.pem -out .local/certs/cert$i.der 2>/dev/null
  openssl pkcs8 -topk8 -nocrypt -in .local/certs/k.pem -outform DER -out .local/certs/key$i.der
  {
    printf '[network]\nmy_id = %s\nbind_addr = "127.0.0.1:%s"\nkey_path = ".local/certs/key%s.der"\nmax_frame_length = 469762056\n' $i $((10100+i)) $i
    for j in 0 1 2; do printf '\n[[network.parties]]\nid = %s\ndns_name = "127.0.0.1:%s"\ncert_path = ".local/certs/cert%s.der"\n' $j $((10100+j)) $j; done
  } > .local/certs/red$i.toml
done
rm .local/certs/k.pem
chmod 600 .local/certs/key*.der
