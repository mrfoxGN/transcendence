#!/bin/sh
set -eu
umask 077

mkdir -p /certs
cd /certs

openssl req -x509 -nodes -newkey rsa:2048 -sha256 -days 365 \
  -keyout privkey.pem \
  -out fullchain.pem \
  -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"

chmod 600 privkey.pem
chmod 644 fullchain.pem
echo "Certificate ready in /certs"
