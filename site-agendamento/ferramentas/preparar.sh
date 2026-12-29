#!/bin/bash
# Deixa uma máquina nova pronta para testar o painel, o site e a extensão. Pode rodar de novo (só faz o que falta).
set -e
source "$(dirname "$0")/comum.sh"
[ -x "$AG_PGBIN/initdb" ] || { echo "instalando o Postgres 16"; apt-get install -y -q postgresql-16 >/dev/null; }
[ -f "$AG_LIBFT" ] || { echo "instalando o faketime"; (apt-get install -y -q faketime || { apt-get update -q; apt-get install -y -q faketime; }) >/dev/null 2>&1; }
if [ ! -d "$AG_NODE/node_modules/pg" ] || [ ! -d "$AG_NODE/node_modules/http_ece" ]; then
  echo "instalando os pacotes de teste do Node"; mkdir -p "$AG_NODE"; npm install --prefix "$AG_NODE" --no-audit --no-fund --silent pg@8 http_ece@1
fi
node -e "require('pg'); require('http_ece'); require('playwright')" || { echo "falta um pacote do Node (o playwright já vem na máquina da nuvem)"; exit 1; }
ag_liga
echo "pronto: banco local na porta $AG_PORTA. Agora: testes/rodar.sh"
