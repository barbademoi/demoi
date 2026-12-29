#!/bin/bash
# Banco LOCAL de teste (nunca o real).
#   banco.sh ligar                     liga o Postgres local
#   banco.sh um teste_x.sql [banco]    roda só um teste de banco, num banco descartável (relógio de verdade)
#   banco.sh ensaio 059                ensaia uma migração: monta até a anterior, aplica 2 vezes e mostra a impressão
#                                      digital de antes e de depois (o banco real tem que dar as mesmas)
#   banco.sh digital <banco>           impressão digital de um banco local
set -e
source "$(dirname "$0")/comum.sh"
export PGOPTIONS="-c client_min_messages=warning"
ag_liga
case "$1" in
  ligar) echo "ligado na porta $AG_PORTA" ;;
  um) D=${3:-t_um}; ag_monta "$PG" "$D"
      (sed -n 1,8p "$AG_RAIZ/testes/teste_local.sql"; cat "$AG_RAIZ/testes/$2") | $PG -d "$D" -q -tA 2>&1 | grep -E "FAIL|ERROR|falhas" | cut -c1-1200 ;;
  ensaio) N=$((10#$2)); F=$(ls "$AG_RAIZ"/db/$(printf '%03d' $N)*.sql)
      ag_monta "$PG" t_ensaio $((N-1)); echo "antes:  $(ag_digital t_ensaio)"
      for i in 1 2; do $PG -d t_ensaio -q -v ON_ERROR_STOP=1 -f "$F" >/dev/null; echo "depois: $(ag_digital t_ensaio)   (aplicação $i)"; done
      echo "arquivo: $(basename "$F") $(md5sum < "$F" | cut -c1-32), comandos só do psql: $(grep -cE '^\s*\\' "$F" || true)" ;;
  digital) ag_digital "$2" ;;
  *) sed -n 2,9p "$0"; exit 1 ;;
esac
