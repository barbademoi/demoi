#!/bin/bash
# Testes do sistema de agendamento em Postgres LOCAL de teste (nunca no banco real).
# Precisa: Postgres 16 (usuário postgres), libfaketime (apt-get install -y faketime) e Node com "pg" e "playwright".
#   ./rodar.sh          tudo (banco + painel + site)
#   ./rodar.sh banco    só os testes de banco
# PGHOST/PGPORT apontam o Postgres usado pelos testes no navegador (relógio real).
#
# Os testes de banco foram escritos para "hoje = terça 15/12/2026, 10h" (usam datas fixas como 16/12 e 17/12).
# Por isso eles rodam num segundo Postgres local com o relógio começando nessa hora (libfaketime):
# o resultado não muda com o dia ou a hora em que o teste roda.
set -e
export PGOPTIONS="-c client_min_messages=warning"
cd "$(dirname "$0")"
PGBIN=${PGBIN:-/usr/lib/postgresql/16/bin}
MIGRACOES="001_init 002_seed_demoi 003_admin 004a_estrutura 004b_regras 004c_painel 005_fila_perguntas 006_notificacoes
  007_search_path 008_clube_cobrancas 009_historico_cliente 010_comanda_clube 011_atraso_encaixe 012_whatsapp 013_wa_modo_teste 014_wa_omni 015_wa_lembretes
  016_comanda 017_site_redes 018_equipe 019_pagamentos 020_area_cliente 021_push 022_search_path 023_pag_taxas 024_profissionais 025_vagas_credito 026_um_servico_clube 027_ordem_vagas 028_mensagens_clube 029_promocoes 030_fotos 031_importado 032_comandas_importadas 033_assinantes_importados 034_app_cliente 035_incentivo_app 036_agendamentos_futuros 037_avisos_sem_codigo 038_ler_tudo_agenda_servico 039_brinde_no_horario 040_cortesia 041_tempo_comanda 042_sem_telefone_desconto_produtos 043_vendas_historico_bloqueios_varios 044_encerrar_exclui_contrato 045_lista_clientes 046_vencimento_e_taxa_do_clube 047_valor_do_clube_pelo_vencimento 048_horas_do_clube_pelo_tempo_padrao 049_valor_do_clube_pelo_pagamento 050_partes_do_clube_pelo_relatorio 051_quem_recebe_avisos 052_importacao_confere_com_la 053_clube_por_plano_e_relatorio_lido 054_relatorio_lido_confere 055_igual_ao_agenda_servico 056_ligacao_barbermeta 057_horas_do_clube_iguais_as_de_la 058_vender_assinatura_na_comanda"
P="psql -h ${PGHOST:-/var/lib/postgresql/agtest/sock} -p ${PGPORT:-54329} -U postgres"
FIXO=${FIXO_DIR:-/var/lib/postgresql/agtest/fixo}
FIXO_PORTA=${FIXO_PORTA:-54330}
FIXO_HORA=${FIXO_HORA:-2026-12-15 13:00:00}   # em UTC, = 10h de São Paulo
PF="psql -h $FIXO/sock -p $FIXO_PORTA -U postgres"
LIBFT=/usr/lib/x86_64-linux-gnu/faketime/libfaketime.so.1
novo_banco(){ # $1 = comando psql do servidor
  $1 -d postgres -q -c "drop database if exists t" -c "create database t"
  $1 -d t -q -v ON_ERROR_STOP=1 -f stub.sql -f stub_barbermeta.sql
  for f in $MIGRACOES; do
    $1 -d t -q -v ON_ERROR_STOP=1 -c "set search_path=public,extensions" -f ../db/$f.sql >/dev/null
  done
}
relogio_fixo(){ # (re)liga o Postgres do relógio fixo: o relógio recomeça em FIXO_HORA a cada rodada
  [ -f "$LIBFT" ] || { echo "Falta o libfaketime: apt-get install -y faketime"; exit 1; }
  if [ ! -d "$FIXO/data" ]; then
    mkdir -p "$FIXO/sock"; chown -R postgres "$FIXO"
    runuser -u postgres -- $PGBIN/initdb -D "$FIXO/data" -A trust -U postgres --encoding=UTF8 --locale=C.UTF-8 >/dev/null
  fi
  runuser -u postgres -- $PGBIN/pg_ctl -D "$FIXO/data" -m fast stop >/dev/null 2>&1 || true
  runuser -u postgres -- env LD_PRELOAD="$LIBFT" FAKETIME="@$FIXO_HORA" FAKETIME_DONT_FAKE_MONOTONIC=1 \
    $PGBIN/pg_ctl -D "$FIXO/data" -l "$FIXO/log" -o "-k $FIXO/sock -p $FIXO_PORTA -c timezone=UTC" -w start >/dev/null
}
echo "== funções do banco (painel + site + segurança), relógio em 15/12/2026 10h =="
relogio_fixo; novo_banco "$PF"; cat teste_local.sql teste_publico.sql teste_notif.sql teste_clube.sql teste_historico.sql teste_comanda.sql \
  teste_atraso_antes.sql ../db/011_atraso_encaixe.sql teste_atraso.sql ../db/012_whatsapp.sql ../db/013_wa_modo_teste.sql ../db/014_wa_omni.sql teste_whatsapp.sql \
  teste_omni_antes.sql ../db/014_wa_omni.sql teste_whatsapp_omni.sql \
  teste_lembretes_antes.sql ../db/015_wa_lembretes.sql teste_lembretes_meio.sql ../db/015_wa_lembretes.sql teste_whatsapp_lembretes.sql \
  ../db/016_comanda.sql teste_comanda_editar.sql \
  ../db/017_site_redes.sql teste_site_redes.sql \
  ../db/018_equipe.sql teste_equipe.sql \
  ../db/019_pagamentos.sql teste_pagamentos.sql \
  ../db/020_area_cliente.sql teste_area_cliente.sql \
  ../db/021_push.sql ../db/022_search_path.sql teste_push.sql \
  ../db/023_pag_taxas.sql teste_pag_taxas.sql \
  ../db/024_profissionais.sql teste_profissionais.sql \
  ../db/025_vagas_credito.sql teste_vagas_credito.sql \
  ../db/026_um_servico_clube.sql teste_um_clube.sql \
  ../db/027_ordem_vagas.sql teste_ordem_vagas.sql \
  ../db/028_mensagens_clube.sql teste_mensagens_clube.sql \
  ../db/029_promocoes.sql teste_promocoes.sql \
  ../db/030_fotos.sql teste_fotos.sql \
  ../db/031_importado.sql ../db/032_comandas_importadas.sql teste_importado.sql \
  ../db/032_comandas_importadas.sql teste_comandas_importadas.sql \
  ../db/033_assinantes_importados.sql teste_assinantes_importados.sql \
  ../db/034_app_cliente.sql teste_app_cliente.sql \
  ../db/035_incentivo_app.sql teste_incentivo_app.sql \
  ../db/036_agendamentos_futuros.sql teste_futuros.sql \
  ../db/037_avisos_sem_codigo.sql teste_avisos_sem_codigo.sql \
  ../db/038_ler_tudo_agenda_servico.sql teste_as_completo.sql \
  ../db/039_brinde_no_horario.sql teste_brinde_horario.sql \
  ../db/040_cortesia.sql teste_cortesia.sql \
  ../db/041_tempo_comanda.sql teste_tempo_comanda.sql \
  ../db/042_sem_telefone_desconto_produtos.sql teste_sem_telefone.sql \
  ../db/043_vendas_historico_bloqueios_varios.sql teste_vendas_historico.sql \
  ../db/044_encerrar_exclui_contrato.sql teste_encerrar_exclui.sql \
  ../db/045_lista_clientes.sql teste_lista_clientes.sql \
  ../db/046_vencimento_e_taxa_do_clube.sql teste_taxa_clube.sql \
  ../db/047_valor_do_clube_pelo_vencimento.sql teste_valor_clube.sql \
  ../db/048_horas_do_clube_pelo_tempo_padrao.sql teste_horas_clube.sql \
  ../db/049_valor_do_clube_pelo_pagamento.sql teste_valor_pagamento.sql \
  ../db/050_partes_do_clube_pelo_relatorio.sql teste_partes_relatorio.sql \
  ../db/051_quem_recebe_avisos.sql teste_quem_recebe.sql \
  ../db/052_importacao_confere_com_la.sql teste_importacao_confere.sql \
  ../db/053_clube_por_plano_e_relatorio_lido.sql teste_clube_por_plano.sql \
  ../db/054_relatorio_lido_confere.sql teste_relatorio_confere.sql \
  ../db/055_igual_ao_agenda_servico.sql teste_igual_la.sql \
  ../db/056_ligacao_barbermeta.sql teste_barbermeta.sql \
  ../db/057_horas_do_clube_iguais_as_de_la.sql teste_horas_iguais.sql \
  ../db/058_vender_assinatura_na_comanda.sql teste_vender_na_comanda.sql \
  | $PF -d t -q 2>&1 | grep -E "FAIL|FALHA|ERROR|ok / "
[ "$1" = banco ] && exit 0
echo "== função ag-pagamento (InfinitePay de mentira) =="; novo_banco "$P"; node teste_ag_pagamento.mjs 2>&1 | grep -E 'FALHA|RESULTADO'
echo "== função ag-push (serviço de push de mentira) =="; novo_banco "$P"; node teste_ag_push.mjs 2>&1 | grep -E 'FALHA|RESULTADO'
echo "== sair e desligar os avisos ao mesmo tempo (app do cliente) =="; novo_banco "$P"; node teste_concorrencia_app.mjs 2>&1 | grep -E 'FALHA|RESULTADO'
echo "== função ag-foto (fotos dos serviços) =="; novo_banco "$P"; node teste_ag_foto.mjs 2>&1 | grep -E 'FALHA|RESULTADO'
echo "== receptor de notificações do painel (sw.js) =="; node teste_sw.mjs 2>&1 | grep -E 'FALHA|RESULTADO'
echo "== receptor de notificações do site (app do cliente) =="; node teste_sw_cliente.mjs 2>&1 | grep -E 'FALHA|RESULTADO'
echo "== extensão: exportar os agendamentos do Agenda Serviço (página de mentira) =="; node extensao_exportar.test.js 2>&1 | grep -E 'FALHA|RESULTADO'
echo "== extensão: ler tudo do Agenda Serviço (página de mentira) =="; node extensao_completo.test.js 2>&1 | grep -E 'FALHA|RESULTADO'
echo "== extensão: mapa das telas, só estrutura (página de mentira) =="; node extensao_mapa.test.js 2>&1 | grep -E 'FALHA|RESULTADO'
echo "== extensão: mapa das telas com a extensão carregada no navegador =="; node extensao_mapa_real.test.js 2>&1 | grep -E 'FALHA|RESULTADO'
echo "== extensão: ler o Relatório com a extensão carregada no navegador =="; node extensao_relatorio.test.js 2>&1 | grep -E 'FALHA|RESULTADO'
echo "== painel no navegador =="; novo_banco "$P"; node admin.test.js | grep -E 'FALHA|RESULTADO|erros|^  '
echo "== painel no navegador: Relatório lido no Agenda Serviço e clube por plano =="; novo_banco "$P"; node admin_relatorio.test.js | grep -E 'FALHA|RESULTADO'
echo "== painel no navegador: deixar igual ao Agenda Serviço =="; novo_banco "$P"; node admin_igual.test.js | grep -E 'FALHA|RESULTADO'
echo "== painel no navegador: ligação com o BarberMeta =="; novo_banco "$P"; node admin_barbermeta.test.js | grep -E 'FALHA|RESULTADO'
echo "== painel no navegador: vender assinatura pela comanda =="; novo_banco "$P"; node admin_vender.test.js 2>/dev/null | grep -E 'FALHA|RESULTADO'
echo "== site do cliente no navegador =="; novo_banco "$P"; node app.test.js | grep -E 'FALHA|RESULTADO|erros|^  '
