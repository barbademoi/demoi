#!/bin/bash
# Testes do sistema de agendamento num Postgres LOCAL de teste (nunca no banco real).
# Precisa: Postgres 16 rodando (PGHOST/PGPORT), usuário postgres, Node com "pg" e "playwright".
#   PGHOST=/caminho/do/socket PGPORT=54329 ./rodar.sh
set -e
cd "$(dirname "$0")"
P="psql -h ${PGHOST:-/var/lib/postgresql/agtest/sock} -p ${PGPORT:-54329} -U postgres"
novo_banco(){
  $P -d postgres -q -c "drop database if exists t" -c "create database t"
  $P -d t -q -v ON_ERROR_STOP=1 -f stub.sql
  for f in 001_init 002_seed_demoi 003_admin 004a_estrutura 004b_regras 004c_painel 005_fila_perguntas 006_notificacoes 007_search_path 008_clube_cobrancas 009_historico_cliente 010_comanda_clube 011_atraso_encaixe 012_whatsapp 013_wa_modo_teste; do
    $P -d t -q -v ON_ERROR_STOP=1 -c "set search_path=public,extensions" -f ../db/$f.sql >/dev/null
  done
}
echo "== funções do banco (painel + site + segurança) =="
novo_banco; cat teste_local.sql teste_publico.sql teste_notif.sql teste_clube.sql teste_historico.sql teste_comanda.sql \
  teste_atraso_antes.sql ../db/011_atraso_encaixe.sql teste_atraso.sql ../db/012_whatsapp.sql ../db/013_wa_modo_teste.sql teste_whatsapp.sql | $P -d t -q 2>&1 | grep -E "FAIL|FALHA|ok / "
echo "== painel no navegador =="; novo_banco; node admin.test.js | grep -E 'FALHA|RESULTADO|erros'
echo "== site do cliente no navegador =="; novo_banco; node app.test.js | grep -E 'FALHA|RESULTADO|erros'
